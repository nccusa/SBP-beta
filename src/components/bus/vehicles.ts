// 車輛資料模型：即時資料 → 每條路線、每個方向的車位置。首頁路線圖、路線摘要、路線頁、方向切換器都只讀這一份。
//
// 一條路線是一圈：去程 stops（行政大樓 … 折返站）接返程 down（折返站 … 行政大樓），折返站只算一次。
//   loop = [...stops, ...down.slice(1)]，折返站在 loop 的第 T = stops.length - 1 格。
// 每台車先放到這一圈上（位置 p＋是否停靠），再投影到兩個方向：
//   去程看 p ≤ T 的部分，返程看 p ≥ T 的部分，所以折返站同時屬於兩個方向：
//     停在折返站     → 去程最後一站「停靠中」，返程第一站也「停靠中」（同一台車，兩張圖同時亮）
//     離開折返站     → 去程不再畫（照動畫規則縮回）；返程畫成「從第一站開往第二站」
//   ※ 2 路六期運動場、3 路山居學習中心在公開資料裡只有去程的站牌編號：車離開折返站後，
//     資料會一直停在「離開去程折返站」，直到抵達返程第一個有編號的站（2 路研創中心、3 路好漢坡）。
//     這段期間推定它已進入返程、正開往返程第二站；推定的時效跟一般行駛中事件相同（live.ts 的 MOVING_MAX_AGE，10 分鐘），
//     超過就當作資料過期不畫。
//   行政大樓（去程起點＝返程終點）不共用：回到行政大樓的車可能是收班或休息，不能當作下一班已就位。
import type { Dir, Route } from "@/data";
import type { Computed } from "@/logic";
import type { LiveBus } from "@/live";
import { progressBetween } from "@/geo";
import type { BusSpot } from "./realtime";

export type RouteVehicles = {
  /** 各方向上的車位置（at 是該方向停靠站列表的索引） */
  spots: Record<Dir, BusSpot[]>;
  /** 實際回報位置的車有幾台（折返站兩個方向都畫，但只算一台；依班表推定的車會畫，但不算進來） */
  count: number;
  /** 預設看哪個方向：返程有車而去程沒有時看返程，否則看去程 */
  dir: Dir;
};

/** 車在一圈上的位置；-1 表示不在這條路線上，或已經離開返程終點（行駛方向無法判斷） */
export function loopPos(r: Route, b: LiveBus): { p: number; onStop: boolean } | null {
  if (b.no !== r.no) return null;
  const T = r.stops.length - 1;
  const end = T + r.down.length - 1;
  let p: number;
  if (b.dir === "up") p = r.stops.indexOf(b.stop);
  else {
    const i = r.down.indexOf(b.stop);
    p = i < 0 ? -1 : T + i;
  }
  if (p < 0) return null;
  // 離開返程終點（行政大樓）：可能收班回場或繞去排班，不畫
  if (p === end && !b.onStop) return null;
  return { p, onStop: b.onStop };
}

export function routeVehicles(r: Route, buses: LiveBus[] | null): RouteVehicles {
  const T = r.stops.length - 1;
  const up: BusSpot[] = [];
  const down: BusSpot[] = [];
  let count = 0;
  for (const b of buses ?? []) {
    const pos = loopPos(r, b);
    if (!pos) continue;
    if (!b.presumed) count++;
    const { p, onStop } = pos;
    // 去程：停在折返站以前（含折返站）；離開折返站的已經不屬於去程
    const spot = (list: string[], at: number): BusSpot => ({
      id: b.id,
      at,
      onStop,
      ...(!onStop && { f: progressBetween(list[at], list[at + 1], b.pos) }),
      ...(b.presumed && { presumed: true }),
    });
    if (p < T || (p === T && onStop)) up.push(spot(r.stops, p));
    // 返程：從折返站開始（停在折返站、離開折返站往返程第二站，以及之後）
    if (p >= T) down.push(spot(r.down, p - T));
  }
  return { spots: { up, down }, count, dir: down.length > 0 && up.length === 0 ? "down" : "up" };
}

export type Vehicles = Record<string, RouteVehicles>;

/** 發車前幾分鐘內，預設車已經在起站等 */
export const PARK_MINS = 3;

/**
 * 有班表的路線在發車前 3 分鐘內，預設車已停在行政大樓（去程第一站）；即時資料已有車停在那裡就不重複加。
 * 發車的那一分鐘裡，如果已經有車剛從行政大樓開出去，那就是這一班，也不再加（不然會憑空多一台停著的車）。
 */
export function parkedBuses(computed: { r: Route; c: Computed }[], fetched: LiveBus[] | null): LiveBus[] {
  return computed
    .filter(({ r, c }) => !r.isDemand && !c.isClosed && c.diff >= 0 && c.diff <= PARK_MINS)
    .filter(({ r, c }) => !fetched?.some((b) => {
      const at = b.no === r.no && b.dir === "up" ? r.stops.indexOf(b.stop) : -1;
      return (at === 0 && b.onStop) || (c.diff === 0 && (at === 0 || at === 1));
    }))
    .map(({ r }) => ({ id: `parked-${r.no}`, no: r.no, dir: "up", stop: r.stops[0], onStop: true, presumed: true }));
}

/** 即時資料＋預設停在行政大樓的車；兩者都沒有時是 null（畫面只看班表） */
export function withParked(computed: { r: Route; c: Computed }[], fetched: LiveBus[] | null): LiveBus[] | null {
  const parked = parkedBuses(computed, fetched);
  return fetched || parked.length ? [...(fetched ?? []), ...parked] : null;
}

/** 今天不行駛、沒有資料時用 */
export const NO_VEHICLES: RouteVehicles = { spots: { up: [], down: [] }, count: 0, dir: "up" };

/** 所有路線一次算好；App 每次收到新資料算一次，往下傳給所有畫面 */
export function buildVehicles(routes: Route[], buses: LiveBus[] | null): Vehicles {
  const out: Vehicles = {};
  for (const r of routes) out[r.no] = routeVehicles(r, buses);
  return out;
}

/**
 * 方向切換器的小藍點：這個方向有沒有「另一張圖看不到的車」。
 * 停在折返站的車兩張圖都畫，不用提示；它離開折返站、從原本那張圖開出去時，另一個方向的點才亮起來接手。
 */
export const busyDirs = (list: RouteVehicles[]): Record<Dir, boolean> => {
  const only = (d: Dir, other: Dir) => list.some(({ spots }) => spots[d].some((s) => !spots[other].some((o) => o.id === s.id)));
  return { up: only("up", "down"), down: only("down", "up") };
};
