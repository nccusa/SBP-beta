// 依使用者位置決定首頁預設打開去程或返程。
//
// 也用來在路線圖上標出「離你最近的站」。
//
// 站牌座標來源：
// - 行政大樓、百年樓、藝文中心（又稱國際大樓）、山居學習中心、自強十舍、研創中心、六期運動場：Sami 提供（2026-12-09，實地座標）
// - 好漢坡：OpenStreetMap 的 bus_stop 節點（© OpenStreetMap contributors，ODbL），2026-12-09 以 Overpass API 查詢；同名站有兩個站牌時取平均
// - 自強一二三舍：3 路停靠這一站時車機回報的座標（2026-12-12 17:22，車速 0，兩筆平均）。
//   原本暫用「大草坪(自強宿舍)」站牌，離實際停靠處約 500 公尺
import type { Dir } from "@/data";
import { readStore, writeStore } from "@/lib/storage";

export type LatLon = [lat: number, lon: number];

export const STOP_COORDS: Record<string, LatLon> = {
  行政大樓: [24.986389, 121.574778],
  百年樓: [24.9825, 121.573417],
  藝文中心: [24.981417, 121.57225], // 又稱國際大樓
  好漢坡: [24.98035, 121.5704],
  自強一二三舍: [24.97911, 121.56915],
  山居學習中心: [24.979472, 121.570694],
  自強十舍: [24.98, 121.57175],
  研創中心: [24.979778, 121.5745],
  六期運動場: [24.979972, 121.577167],
};

/** 路線圖上標「離你最近的站」的距離上限；再遠就當作不在校園的站附近，不標 */
export const MARK_METERS = 300;

/** 離最近站牌多遠以內才算「在這一站」 */
export const NEAR_METERS = 150;

/** 在這些站的人通常要下山，預設打開返程；行政大樓與其他所有情況都打開去程 */
export const DOWN_STOPS = ["藝文中心", "自強十舍", "山居學習中心", "研創中心", "六期運動場"];

export function meters([lat1, lon1]: LatLon, [lat2, lon2]: LatLon) {
  const rad = Math.PI / 180;
  const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * 6371000;
}

/**
 * 車在 a、b 兩站之間走了多少（0～1）：離 a 的距離佔「離 a＋離 b」的比例。
 * 不需要道路形狀，彎路上也會從 0 走到 1；沒有座標時是 undefined。
 */
export function progressBetween(a: string, b: string, pos?: LatLon): number | undefined {
  const [A, B] = [STOP_COORDS[a], STOP_COORDS[b]];
  if (!pos || !A || !B) return undefined;
  const da = meters(pos, A);
  return Math.round((da / (da + meters(pos, B))) * 100) / 100;
}

/** 最近的站，超過 max（預設 NEAR_METERS，自動選方向用）就回傳 null */
export function nearestStop(pos: [number, number], max = NEAR_METERS): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const [name, c] of Object.entries(STOP_COORDS)) {
    const d = meters(pos, c);
    if (d < bestD) [best, bestD] = [name, d];
  }
  return bestD <= max ? best : null;
}

export function dirForStop(stop: string | null): Dir {
  return stop && DOWN_STOPS.includes(stop) ? "down" : "up";
}

/**
 * 取一次位置（最多等 5 秒）。拒絕、不支援、逾時都回傳 null。
 * rough：用基地台／Wi-Fi 的位置，通常一秒內就有，用來先決定方向；誤差比站距還大時不可靠，當作沒有
 */
export function locateOnce(rough = false): Promise<[number, number] | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(rough && p.coords.accuracy > NEAR_METERS ? null : [p.coords.latitude, p.coords.longitude]),
      () => resolve(null),
      { enableHighAccuracy: !rough, timeout: 5000, maximumAge: rough ? 120000 : 60000 },
    );
  });
}

// ── 使用者的選擇（存在這台裝置的 localStorage，不上傳） ──
// on：同意用定位，打開首頁時查一次；off：不用定位；null：還沒問過
export type GeoPref = "on" | "off" | null;
const GEO_KEY = "sbp.geo";
/** 上次看的方向（只有 up／down，不含位置）：定位來不及時先用它，多半就是對的 */
const DIR_KEY = "sbp.dir";
const SEEN_KEY = "sbp.onboarded";

export const getGeoPref = (): GeoPref => {
  const v = readStore("localStorage", GEO_KEY);
  return v === "on" || v === "off" ? v : null;
};
export const setGeoPref = (v: "on" | "off") => writeStore("localStorage", GEO_KEY, v);
export const getLastDir = (): Dir => (readStore("localStorage", DIR_KEY) === "down" ? "down" : "up");
export const setLastDir = (d: Dir) => writeStore("localStorage", DIR_KEY, d);
export const hasSeenOnboarding = () => readStore("localStorage", SEEN_KEY) === "1";
export const markOnboardingSeen = () => writeStore("localStorage", SEEN_KEY, "1");
