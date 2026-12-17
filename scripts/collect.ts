// 蒐集政大校車的進出站紀錄，重算站間秒數（src/segments.json），讓預計到站（src/eta.ts）逐步貼近實際。
//
//   node --experimental-strip-types scripts/collect.ts [分鐘數]
//
// 每 5 秒抓一次臺北市公車動態開放資料的 GetBusEvent（每台車最近一次進站／離站），
// 同一台車「抵達 A」之後接著「抵達下一站 B」，兩者相隔的秒數就是 A>B 的一筆樣本（含在 A 的停靠時間）。
// 起站（行政大樓）車會停很久等發車，改用「離開起站」起算，和 eta.ts 從班表發車時間起算一致。
// 漏抓任何一個事件的那一段就不算，不會用猜的補。
//
// 樣本規則（Sami 2026-12-17 定）：一律以 2 路的數據為準；2 路沒有經過的站段（例如 3 路山居學習中心>好漢坡）才收其他路線。
// 每段保留最近 KEEP 筆，取中位數（偶發塞車或司機休息不會把平均拉走）。
import { gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { BUS_DATA } from "../src/data.ts";
import { STOP } from "../src/stops.ts";

const SRC = "https://tcgbusfs.blob.core.windows.net/blobbus/GetBusEvent.gz";
const OUT = new URL("../src/segments.json", import.meta.url);
const POLL_MS = 5_000;
const KEEP = 60; // 每段保留最近幾筆
const MIN_SEC = 5; // 比這更短或更長的當作資料錯誤
const MAX_SEC = 900;

type Seg = { sec: number; n: number; recent: number[] };
type File = { updated: string | null; segments: Record<string, Seg> };
type BusEvent = { BusID: string; StopID: string; CarOnStop: string; DataTime: string };

const routes = BUS_DATA.weekday;
const loopOf = (no: string) => {
  const r = routes.find((x) => x.no === no)!;
  return { loop: [...r.stops, ...r.down.slice(1)], T: r.stops.length - 1, r };
};
const keysOf = (no: string) => {
  const { loop } = loopOf(no);
  return new Set(loop.slice(1).map((s, i) => `${loop[i]}>${s}`));
};
const ROUTE2 = keysOf("2");

/** 車在一圈上的第幾站（折返站算去程那一格）；不在政大校車路線上是 null */
function posOf(e: BusEvent): { no: string; p: number } | null {
  const st = STOP.get(Number(e.StopID));
  if (!st) return null;
  const { r, T } = loopOf(st.no);
  const i = st.dir === "up" ? r.stops.indexOf(st.name) : r.down.indexOf(st.name);
  if (i < 0) return null;
  return { no: st.no, p: st.dir === "up" ? i : T + i };
}
const timeOf = (t: string) => Date.parse(t.replace(" ", "T") + "+08:00") / 1000;

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
}

/** 新樣本併進原本的檔案：每段只留最近 KEEP 筆，重算中位數 */
export function merge(file: File, add: Record<string, number[]>, now: string): File {
  const segments = { ...file.segments };
  for (const [k, xs] of Object.entries(add)) {
    if (!xs.length) continue;
    const recent = [...(segments[k]?.recent ?? []), ...xs].slice(-KEEP);
    segments[k] = { sec: median(recent), n: recent.length, recent };
  }
  return { updated: now, segments: Object.fromEntries(Object.entries(segments).sort(([a], [b]) => a.localeCompare(b))) };
}

/** 逐筆餵事件，湊出站段樣本 */
export function makeRecorder() {
  const seen = new Map<string, string>(); // 車 → 上一筆事件（避免同一筆重複算）
  const mark = new Map<string, { no: string; p: number; t: number }>(); // 車 → 起算點
  const samples: Record<string, number[]> = {};
  const feed = (e: BusEvent) => {
    const sig = `${e.StopID}|${e.CarOnStop}|${e.DataTime}`;
    if (seen.get(e.BusID) === sig) return;
    seen.set(e.BusID, sig);
    const pos = posOf(e);
    if (!pos) return void mark.delete(e.BusID);
    const t = timeOf(e.DataTime);
    const { no, p } = pos;
    if (e.CarOnStop === "1") {
      const m = mark.get(e.BusID);
      if (m && m.no === no && p === m.p + 1 && t - m.t >= MIN_SEC && t - m.t <= MAX_SEC) {
        const { loop } = loopOf(no);
        const k = `${loop[m.p]}>${loop[p]}`;
        if (no === "2" || !ROUTE2.has(k)) (samples[k] ??= []).push(t - m.t);
      }
      // 起站要等離站才起算
      if (p === 0) mark.delete(e.BusID);
      else mark.set(e.BusID, { no, p, t });
    } else if (p === 0) mark.set(e.BusID, { no, p, t });
  };
  return { feed, samples };
}

async function main() {
  const minutes = Number(process.argv[2] ?? 60);
  const until = Date.now() + minutes * 60_000;
  const rec = makeRecorder();
  let polls = 0;
  let fails = 0;
  while (Date.now() < until) {
    const started = Date.now();
    try {
      const res = await fetch(SRC, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error(String(res.status));
      const text = gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8").replace(/^\ufeff/, "");
      for (const e of (JSON.parse(text).BusInfo ?? []) as BusEvent[]) rec.feed(e);
      polls++;
    } catch {
      fails++;
    }
    await new Promise((r) => setTimeout(r, Math.max(0, POLL_MS - (Date.now() - started))));
  }
  const n = Object.values(rec.samples).reduce((a, xs) => a + xs.length, 0);
  // 沒有新樣本就不動檔案（不產生只改時間的 commit）
  if (n > 0) {
    const file: File = JSON.parse(readFileSync(OUT, "utf8"));
    const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
    writeFileSync(OUT, JSON.stringify(merge(file, rec.samples, now), null, 2) + "\n");
  }
  console.log(`抓了 ${polls} 次（失敗 ${fails} 次），新樣本 ${n} 筆`);
  for (const [k, xs] of Object.entries(rec.samples)) console.log(`  ${k}: ${xs.join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
