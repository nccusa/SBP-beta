// 即時動態：臺北市公車動態資訊開放資料（Data.Taipei）
// 只用車輛位置（GetBusData）與停靠站（GetBusEvent）。
// 開放資料沒有政大校車的預估到站時間；車上人數與擁擠度數值不會變動、車輛規格與總務處公告不符，所以都不使用。
import { useEffect, useState } from "react";
import { BUS_DATA, type Dir } from "./data";
import type { LatLon } from "./geo";

export const BASE = "https://tcgbusfs.blob.core.windows.net/blobbus/";
export const POLL_MS = 5_000; // 實測來源檔案約每 5 秒換一版，再快也沒有新資料
export const GPS_MAX_AGE = 3 * 60_000; // 車機超過 3 分鐘沒回報就當作離線
// 停靠站紀錄只在進站、離站時更新，停在站上的車紀錄會一直停在進站那一刻，所以停靠中不設期限；
// 離站後超過 10 分鐘都沒有抵達下一站（校園內站距很短），就不再顯示位置
export const MOVING_MAX_AGE = 10 * 60_000;
export const KEEP_ON_ERROR = 60_000; // 偶爾抓取失敗時，沿用 1 分鐘內的上一筆資料，避免畫面閃爍
export const FETCH_TIMEOUT = 8_000; // 一次請求（含下載）最久等多久；沒有上限的話，連線卡住時輪詢會整個停住

/**
 * id：車號（BusID），只用來認出前後兩次資料裡的同一台車，不顯示。
 * pos：車機回報的經緯度，行駛中用來算走到兩站之間的哪裡（vehicles.ts）。
 * presumed：依班表推定停在起站的車（vehicles.ts parkedBuses），不是實際回報的位置。
 * since：這次進站或離站事件的時間（臺北時間字串），預計到站從這一刻起算（eta.ts）。
 */
export type LiveBus = { id: string; no: string; dir: Dir; stop: string; onStop: boolean; pos?: LatLon; presumed?: true; since?: string };

export { STOP } from "./stops";
import { STOP } from "./stops";

// 開發時檢查：對照表的站名必須出現在 data.ts 的路線裡，改了其中一邊忘了改另一邊時會在 console 提醒
if (import.meta.env.DEV) {
  const all = [...BUS_DATA.weekday, ...BUS_DATA.weekend];
  for (const [id, { no, dir, name }] of STOP) {
    const r = all.find((x) => x.no === no);
    if (!r || !(dir === "up" ? r.stops : r.down).includes(name)) console.warn(`live.ts：站牌 ${id}（${no} 路 ${name}）不在 data.ts 的路線裡`);
  }
}

export type BusData = { BusID: string; DutyStatus: string; BusStatus: string; DataTime: string; Latitude?: string; Longitude?: string; [k: string]: unknown };
export type BusEvent = { BusID: string; StopID: string; CarOnStop: string; DataTime: string; [k: string]: unknown };

// 資料時間是臺北時間，不依使用者手機的時區
export const ageAt = (now: number, t: string) => now - new Date(t.replace(" ", "T") + "+08:00").getTime();

/** 一次下載的量測（管理員頁用；正式頁不傳，不量） */
export type LoadStat = { name: string; status: number; gzBytes: number; jsonBytes: number; fetchMs: number; unzipMs: number; parseMs: number; rows: number };

async function load<T>(name: string, signal?: AbortSignal, stats?: LoadStat[]): Promise<T[]> {
  const t0 = performance.now();
  // no-cache：每次都向伺服器確認，檔案沒換版時只回 304，不重新下載
  const res = await fetch(`${BASE}${name}.gz`, { cache: "no-cache", signal });
  if (!res.ok || !res.body) {
    stats?.push({ name, status: res.status, gzBytes: 0, jsonBytes: 0, fetchMs: performance.now() - t0, unzipMs: 0, parseMs: 0, rows: 0 });
    throw new Error(`${name} ${res.status}`);
  }
  if (!stats) {
    // 伺服器回傳原始 gzip 檔，要在瀏覽器解壓
    const text = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).text();
    return JSON.parse(text.replace(/^\ufeff/, "")).BusInfo ?? [];
  }
  const gz = await res.arrayBuffer();
  const t1 = performance.now();
  const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  const t2 = performance.now();
  const rows: T[] = JSON.parse(text.replace(/^\ufeff/, "")).BusInfo ?? [];
  stats.push({ name, status: res.status, gzBytes: gz.byteLength, jsonBytes: text.length, fetchMs: t1 - t0, unzipMs: t2 - t1, parseMs: performance.now() - t2, rows: rows.length });
  return rows;
}

/** 兩支原始資料，不做任何處理 */
export async function fetchRaw(signal?: AbortSignal, stats?: LoadStat[]): Promise<{ gps: BusData[]; events: BusEvent[] }> {
  const [gps, events] = await Promise.all([load<BusData>("GetBusData", signal, stats), load<BusEvent>("GetBusEvent", signal, stats)]);
  return { gps, events };
}

/**
 * 抓一次資料。memory 是上一輪各車的 GPS 列：實測 GetBusData 偶爾漏掉某台車 1～2 輪（事件還在），
 * 直接照新資料畫會讓車消失再出現在前面（像瞬移），所以漏掉時沿用上一筆 GPS 列，仍受 GPS_MAX_AGE（3 分鐘）限制。
 */
export async function fetchLive(memory?: Map<string, BusData>, signal?: AbortSignal): Promise<LiveBus[]> {
  const { gps: fresh, events } = await fetchRaw(signal);
  const gps = memory ? mergeGps(memory, fresh) : fresh;
  return parseLive(gps, events, Date.now());
}

/** 新 GPS 列蓋過舊的；這輪沒出現的車沿用上一輪（記憶也一併更新） */
export function mergeGps(memory: Map<string, BusData>, fresh: BusData[]): BusData[] {
  for (const g of fresh) memory.set(g.BusID, g);
  return [...memory.values()];
}

/** 一台車的判斷結果：保留（輸出位置）或丟掉（原因） */
export type Verdict = { keep: LiveBus; why?: undefined } | { keep?: undefined; why: string };

/**
 * 一台車（GPS 列＋它的停靠站事件）要不要畫、畫在哪。正式頁（parseLive）與管理員頁（判斷過程）都只用這一段，
 * 依序檢查，第一個不通過的就是丟掉的原因。
 */
export function judge(g: BusData, e: BusEvent | undefined, now: number): Verdict {
  const age = (t: string) => ageAt(now, t);
  if (g.BusStatus === "99") return { why: "非營運（BusStatus 99）" };
  if (!(age(g.DataTime) < GPS_MAX_AGE)) return { why: "GPS 超過 3 分鐘沒更新" };
  if (!e) return { why: "沒有停靠站事件" };
  if (e.CarOnStop !== "1" && !(age(e.DataTime) < MOVING_MAX_AGE)) return { why: "離站超過 10 分鐘沒抵達下一站" };
  const st = STOP.get(Number(e.StopID));
  if (!st) return { why: "站牌不在政大校車對照表（其他路線）" };
  // 已收班：實測司機常在返程半路（例如 3 路百年樓）就切成收班，車上仍有乘客、仍沿路線開回行政大樓，
  // 所以返程照常畫完；去程（往山上）的收班車不畫
  if (g.DutyStatus === "2" && st.dir === "up") return { why: "去程的收班車（DutyStatus 2）" };
  const lat = Number(g.Latitude);
  const lon = Number(g.Longitude);
  return { keep: { id: g.BusID, no: st.no, dir: st.dir, stop: st.name, onStop: e.CarOnStop === "1", pos: lat && lon ? [lat, lon] : undefined, since: e.DataTime } };
}

/** 原始資料 → 政大校車的位置。純函式（不抓資料），回放錄下來的資料驗證時用同一段 */
export function parseLive(gps: BusData[], events: BusEvent[], now: number): LiveBus[] {
  const eventOf = new Map(events.map((e) => [e.BusID, e]));
  const out: LiveBus[] = [];
  for (const g of gps) {
    const v = judge(g, eventOf.get(g.BusID), now);
    if (v.keep) out.push(v.keep);
  }
  return out;
}

/**
 * 測試模式用的模擬位置：每條營運中的路線兩台車，沿「去程接返程」的整圈每分鐘前進一步（停靠 → 離站 → 下一站停靠…），
 * 兩台相隔半圈。產生的資料和真實資料長得一樣：折返站只用去程站牌回報（離開折返站也是「離開去程折返站」），
 * 所以能測到折返站兩個方向同時亮、離站接上返程的情況。
 */
export function mockLive(routes: { no: string; stops: string[]; down: string[] }[], now: number): LiveBus[] {
  return routes.flatMap((r) => {
    const T = r.stops.length - 1;
    const loop = [...r.stops, ...r.down.slice(1)];
    const steps = loop.length * 2 - 1; // 最後一站（返程終點）只停靠，不再離站
    return [0, Math.floor(steps / 2)].map((offset, k): LiveBus => {
      const id = `mock-${r.no}-${k}`;
      const s = (now + offset) % steps;
      const p = Math.floor(s / 2);
      const onStop = s % 2 === 0;
      return p <= T ? { id, no: r.no, dir: "up", stop: r.stops[p], onStop } : { id, no: r.no, dir: "down", stop: r.down[p - T], onStop };
    });
  });
}

/**
 * 即時資料的狀態。「沒有車」和「沒有資料」是兩回事，畫面要分得出來：
 *   off     不在抓取時段（liveWindow），只看班表
 *   loading 還沒收到第一筆（或離開太久、舊資料已經過期）
 *   ok      buses 可用；空陣列就是真的沒有車
 *   error   抓不到，或瀏覽器不支援解壓縮
 */
export type Live = { status: "off" | "loading" | "error"; buses: null } | { status: "ok"; buses: LiveBus[] };
const NONE = { off: { status: "off", buses: null }, loading: { status: "loading", buses: null }, error: { status: "error", buses: null } } as const;

/**
 * 輪詢：頁面在前景時每 5 秒一輪，同一時間只有一個請求。回傳停止函式。
 * 回到前景（或恢復連線）時一律放棄手上的請求、立刻重抓：手機切到背景時連線常被系統凍住，
 * 等它逾時會讓畫面停在舊位置好幾秒，而回來看的那一刻正是最需要新資料的時候。
 */
export function pollLive(emit: (l: Live) => void, run = fetchLive): () => void {
  let last: Live = NONE.loading;
  const set = (l: Live) => emit((last = l));
  let lastOk = 0;
  const expired = () => Date.now() - lastOk > KEEP_ON_ERROR;
  const memory = new Map<string, BusData>();
  let inflight: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancel = () => {
    clearTimeout(timer);
    const old = inflight;
    inflight = undefined; // 先換掉再中止：被放棄的請求回來時會發現自己已經不是目前這一個
    old?.abort();
  };
  const tick = async () => {
    cancel();
    if (document.visibilityState !== "visible") return; // 背景時不抓，回到前景再抓
    const me = (inflight = new AbortController());
    const limit = setTimeout(() => me.abort(), FETCH_TIMEOUT);
    const started = Date.now();
    let next: Live | undefined;
    try {
      next = { status: "ok", buses: await run(memory, me.signal) };
    } catch {
      // 偶爾失敗或逾時：1 分鐘內沿用上一筆，超過才清掉（畫面回到只看班表）
      if (expired()) next = NONE.error;
    }
    clearTimeout(limit);
    if (inflight !== me) return;
    inflight = undefined;
    if (next?.status === "ok") lastOk = Date.now();
    if (next) set(next);
    // 從這次請求開始算，不會因為下載時間累加而越拖越長
    timer = setTimeout(tick, Math.max(0, POLL_MS - (Date.now() - started)));
  };
  const wake = () => {
    if (document.visibilityState !== "visible") return;
    // 離開太久再回來：先拿掉過期的位置，不等新資料回來才換
    if (lastOk && expired() && last.status === "ok") set(NONE.loading);
    void tick();
  };
  document.addEventListener("visibilitychange", wake);
  addEventListener("online", wake);
  void tick();
  return () => {
    cancel();
    document.removeEventListener("visibilitychange", wake);
    removeEventListener("online", wake);
  };
}

/** 抓取時段內的即時資料 */
export function useLive(enabled: boolean): Live {
  const [live, setLive] = useState<Live>(enabled ? NONE.loading : NONE.off);
  useEffect(() => {
    if (!enabled) return setLive(NONE.off);
    if (typeof DecompressionStream === "undefined") return setLive(NONE.error);
    setLive(NONE.loading);
    return pollLive(setLive);
  }, [enabled]);
  return live;
}
