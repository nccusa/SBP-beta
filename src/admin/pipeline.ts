// 開發用檢視頁的資料管線：一律呼叫正式頁用的函式（live.ts、vehicles.ts、realtime.ts、logic.ts、model.ts），
// 只是把每一步的中間結果留下來給人看，不另寫一套判斷。
import type { Dir, Route } from "@/data";
import { compute, liveWindow, routesOn, type Computed, type Day } from "@/logic";
import { STOP, ageAt, judge, mockLive, type BusData, type BusEvent, type LiveBus, type LoadStat } from "@/live";
import { buildVehicles, loopPos, parkedBuses, withParked, type Vehicles } from "@/components/bus/vehicles";
import { groupSpots, marksOf, mergedStops, stopsOf, type Mark } from "@/components/bus/realtime";
import { routeStatus } from "@/components/bus/model";
import { trackCars, type Car } from "@/components/bus/track";

/** 一台車在篩選管線裡的紀錄 */
export type Trace = {
  busId: string;
  gps?: BusData;
  /** 這輪 GetBusData 沒有這台車，用的是上一輪的 GPS 列（mergeGps） */
  gpsFromMemory: boolean;
  event?: BusEvent;
  gpsAge?: number;
  eventAge?: number;
  stop?: { no: string; dir: Dir; name: string };
  keep?: LiveBus;
  why?: string;
  /** 跟政大校車有關（事件站牌在對照表內，或曾經在政大站牌出現過） */
  campus: boolean;
};

export type Snapshot = {
  t: number;
  /** 測試模式用模擬資料時為 true（沒有原始回應） */
  mock: boolean;
  testMins?: number;
  stats: LoadStat[];
  error?: string;
  rawGps: BusData[];
  rawEvents: BusEvent[];
  traces: Trace[];
  fetched: LiveBus[];
  parked: LiveBus[];
  buses: LiveBus[] | null;
  vehicles: Vehicles;
  /** 與上一筆資料的配對結果（路線-方向 → 這次的車＋上次消失的車） */
  matching: Record<string, { cur: Car[]; gone: Car[] }>;
};

export const DIRS: Dir[] = ["up", "down"];

/** 今天（或測試日）的路線與班表判斷，跟 App.tsx 一樣 */
export function today(day: Day, now: number) {
  return routesOn(day).map((r) => ({ r, c: compute(r, day, now) }));
}

const campusIds = new Set<string>();

/** 原始資料 → 每台車的判斷紀錄。判斷本身是 live.ts 的 judge，和正式頁 parseLive 同一段 */
export function traceAll(gps: BusData[], fresh: Set<string>, events: BusEvent[], now: number): Trace[] {
  const eventOf = new Map(events.map((e) => [e.BusID, e]));
  for (const e of events) if (STOP.has(Number(e.StopID))) campusIds.add(e.BusID);
  const out: Trace[] = gps.map((g) => {
    const e = eventOf.get(g.BusID);
    const v = judge(g, e, now);
    return {
      busId: g.BusID,
      gps: g,
      gpsFromMemory: !fresh.has(g.BusID),
      event: e,
      gpsAge: ageAt(now, g.DataTime),
      eventAge: e && ageAt(now, e.DataTime),
      stop: e && STOP.get(Number(e.StopID)),
      keep: v.keep,
      why: v.why,
      campus: campusIds.has(g.BusID),
    };
  });
  // 只有事件、沒有 GPS 的車（正式頁看不到它們，因為迴圈是從 GPS 列開始）
  const seen = new Set(gps.map((g) => g.BusID));
  for (const e of events)
    if (!seen.has(e.BusID))
      out.push({ busId: e.BusID, gpsFromMemory: false, event: e, eventAge: ageAt(now, e.DataTime), stop: STOP.get(Number(e.StopID)), why: "沒有 GPS 列", campus: campusIds.has(e.BusID) });
  return out;
}

/** 整理成快照：篩選 → 預設停在行政大樓的車 → 車輛模型 → 和上一筆配對 */
export function snapshot(o: {
  t: number;
  mock: boolean;
  testMins?: number;
  stats: LoadStat[];
  error?: string;
  rawGps: BusData[];
  rawEvents: BusEvent[];
  traces: Trace[];
  fetched: LiveBus[] | null;
  computed: { r: Route; c: Computed }[];
  prev?: Snapshot;
}): Snapshot {
  const routes = o.computed.map(({ r }) => r);
  const parked = parkedBuses(o.computed, o.fetched);
  const buses = withParked(o.computed, o.fetched);
  const vehicles = buildVehicles(routes, buses);
  const matching: Snapshot["matching"] = {};
  let seq = 0;
  for (const r of routes)
    for (const d of DIRS) {
      const key = `${r.no}-${d}`;
      const before = o.prev?.matching[key]?.cur ?? [];
      seq = Math.max(seq, ...before.map((b) => b.key));
      matching[key] = trackCars(before, vehicles[r.no].spots[d], stopsOf(r, d).length - 1, !!o.prev && !o.prev.error && !o.error, () => ++seq);
    }
  return { t: o.t, mock: o.mock, testMins: o.testMins, stats: o.stats, error: o.error, rawGps: o.rawGps, rawEvents: o.rawEvents, traces: o.traces, fetched: o.fetched ?? [], parked, buses, vehicles, matching };
}

/** 測試模式：和 App.tsx 一樣用 mockLive 產生位置 */
export function mockSnapshot(computed: { r: Route; c: Computed }[], mins: number, prev?: Snapshot): Snapshot {
  const fetched = mockLive(computed.filter(({ c }) => !c.suspended).map(({ r }) => r).filter((r) => liveWindow(r, mins)), mins);
  return snapshot({ t: Date.now(), mock: true, testMins: mins, stats: [], rawGps: [], rawEvents: [], traces: [], fetched, computed, prev });
}

/** 一台車在車輛模型裡的位置說明 */
export function placeOf(r: Route, b: LiveBus) {
  const pos = loopPos(r, b);
  const T = r.stops.length - 1;
  if (!pos) return { pos, note: b.dir === "down" && b.stop === r.down[r.down.length - 1] && !b.onStop ? "離開返程終點，不畫" : "不在這條路線" };
  const inferred = b.dir === "up" && b.stop === r.turn && !b.onStop;
  const shared = pos.p === T && b.onStop;
  const dirs = [pos.p < T || shared ? "去程" : "", pos.p >= T ? "返程" : ""].filter(Boolean).join("＋");
  return {
    pos,
    dirs,
    note: inferred ? "推定：離開去程折返站 → 返程第一站開往第二站" : shared ? "停在折返站：兩個方向同時停靠" : "",
  };
}

/** 畫面標示（和 StationRouteMatrix／StationListWithProgress 同一組函式） */
export function screenOf(v: Vehicles, routes: Route[], d: Dir) {
  const stations = mergedStops(routes, d);
  return routes.map((r) => {
    const list = stopsOf(r, d);
    const spots = v[r.no]?.spots[d] ?? [];
    const marks = marksOf(list.length, spots);
    const groups = groupSpots(spots);
    // 首頁路線圖：站名 → 合併後的列；路線頁：自己的站列表。兩邊都從同一份 marks 來，逐站比對名稱與標示
    const home = new Map<string, Mark | undefined>();
    marks.forEach((m, k) => home.set(stations[stations.indexOf(list[k])], m));
    const mismatch = list.filter((s, k) => home.get(s) !== marks[k] || !stations.includes(s));
    return { r, list, marks, groups, stations, mismatch };
  });
}

export { routeStatus, ageAt };
