// 蒐集政大校車的進出站紀錄，重算站間秒數（src/segments.json），讓預計到站（src/eta.ts）逐步貼近實際。
//
//   node --experimental-strip-types scripts/collect.ts [分鐘數]
//
// 每 5 秒抓一次臺北市公車動態開放資料的 GetBusEvent（每台車最近一次進站／離站），做兩件事：
//
// 1. 1、2、3 路的每一筆進出站都記進 data/events/（一天一檔），供 analyze.ts 比較各路線、各時段。網站不讀這些檔。
// 2. 算出站間秒數（算法見 events.ts 的 segmentsOf），併進網站用的 src/segments.json。
//
// 網站的樣本規則（Sami 2026-12-17 定，2026-12-23 確認維持）：一律以 2 路的數據為準；
// 2 路沒有經過的站段（例如 3 路山居學習中心>好漢坡）才收其他路線。
// 每段保留最近 KEEP 筆，取中位數（偶發塞車或司機休息不會把平均拉走）。
import { gunzipSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { STOP } from "../src/stops.ts";
import { type Ev, loopOf, median, mergeCsv, segmentsOf } from "./events.ts";

const SRC = "https://tcgbusfs.blob.core.windows.net/blobbus/GetBusEvent.gz";
const OUT = new URL("../src/segments.json", import.meta.url);
const EVENTS = new URL("../data/events/", import.meta.url);
const POLL_MS = 5_000;
const KEEP = 60; // 每段保留最近幾筆

type Seg = { sec: number; n: number; recent: number[] };
type File = { updated: string | null; segments: Record<string, Seg> };
type BusEvent = { BusID: string; StopID: string; CarOnStop: string; DataTime: string };

const { loop: LOOP2 } = loopOf("2");
const ROUTE2 = new Set(LOOP2.slice(1).map((s, i) => `${LOOP2[i]}>${s}`));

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

/** 逐筆餵事件：濾掉重複的與其他公車路線的，留下政大校車的進出站紀錄 */
export function makeRecorder() {
  const seen = new Map<string, string>(); // 車 → 上一筆事件（避免同一筆重複算）
  const events: Ev[] = [];
  const feed = (e: BusEvent) => {
    const st = STOP.get(Number(e.StopID));
    if (!st) return;
    const sig = `${e.StopID}|${e.CarOnStop}|${e.DataTime}`;
    if (seen.get(e.BusID) === sig) return;
    seen.set(e.BusID, sig);
    const [date, time] = e.DataTime.split(" ");
    events.push({ date, time, no: st.no, dir: st.dir, stop: st.name, on: e.CarOnStop === "1", bus: e.BusID });
  };
  return { feed, events };
}

/** 網站用的站間樣本：2 路有的站段只收 2 路 */
export function siteSamples(events: Ev[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const { no, key, sec } of segmentsOf(events)) if (no === "2" || !ROUTE2.has(key)) (out[key] ??= []).push(sec);
  return out;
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
  const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
  const today = now.slice(0, 10);
  // 剛開始蒐集時會讀到車子好幾天前的最後一筆，只留今天的
  const events = rec.events.filter((e) => e.date === today);
  if (events.length) {
    mkdirSync(EVENTS, { recursive: true });
    const csv = new URL(`${today}.csv`, EVENTS);
    writeFileSync(csv, mergeCsv(existsSync(csv) ? readFileSync(csv, "utf8") : "", events));
  }
  const samples = siteSamples(events);
  const n = Object.values(samples).reduce((a, xs) => a + xs.length, 0);
  // 沒有新樣本就不動檔案（不產生只改時間的 commit）
  if (n > 0) {
    const file: File = JSON.parse(readFileSync(OUT, "utf8"));
    writeFileSync(OUT, JSON.stringify(merge(file, samples, now), null, 2) + "\n");
  }
  const per = ["1", "2", "3"].map((no) => `${no} 路 ${events.filter((e) => e.no === no).length}`).join("、");
  console.log(`抓了 ${polls} 次（失敗 ${fails} 次），進出站紀錄：${per}；網站用的新樣本 ${n} 筆`);
  for (const [k, xs] of Object.entries(samples)) console.log(`  ${k}: ${xs.join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
