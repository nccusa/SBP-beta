// 校園公車畫面用的小型 selector：把 data.ts／logic.ts／live.ts 的結果整理成元件要的形狀。
// 不改變那三個檔的行為，只在這裡組合。
import type { Dir, Route } from "@/data";
import { getLang, stopName, tr } from "@/i18n";

/** 三態（Sami 定的）：停靠中＝車在這站；將進站＝車正開往這站（預計抵達，淡藍）；在路上的那一段由線表示，不是站的標示 */
export type Mark = "stop" | "soon";
export const MARK_TEXT: Record<Mark, string> = { stop: "停靠中", soon: "將進站" };
/** 畫面上的說法（依目前語言）；MARK_TEXT 是中文，後台與測試頁用 */
export const markText = (m: Mark) => (m === "stop" ? tr(MARK_TEXT.stop, "At stop") : tr(MARK_TEXT.soon, "Next stop"));
const RANK: Record<Mark, number> = { soon: 1, stop: 2 };

const ZH_NO: Record<string, string> = { "1": "一", "2": "二", "3": "三" };
/** Figma 的路線名稱寫法：「政大二路」 */
export const routeTitle = (r: Pick<Route, "no">) => tr(`政大${ZH_NO[r.no] ?? r.no}路`, `Route ${r.no}`);

/** 某方向的停靠站：去程是 stops（含折返站），返程是 down（從折返站開始） */
export const stopsOf = (r: Route, dir: Dir) => (dir === "up" ? r.stops : r.down);
/** 方向切換的標籤：往折返站／往行政大樓。英文站名放不進切換器，用上山／下山 */
export const dirLabel = (r: Route, dir: Dir) =>
  getLang() === "en" ? (dir === "up" ? "Uphill" : "Downhill") : `往${stopName(dir === "up" ? r.turn : r.down[r.down.length - 1])}`;

/**
 * 一台車在某方向停靠站列表上的位置：停在第 at 站，或行駛在第 at 站與下一站之間（由 vehicles.ts 算出）。
 * f：行駛中走了兩站之間的多少（0～1，依 GPS）；沒有座標時不給。
 */
export type BusSpot = { id: string; at: number; onStop: boolean; f?: number; presumed?: true };
/** 同一位置的車合併後的標示 */
export type Spot = Pick<BusSpot, "at" | "onStop"> & { count: number };

/**
 * 每一站的即時標示，規則與原本的頁面相同：
 * 車停在 A → A「停靠中」、B「將進站」（淡藍）；車離開 A 往 B → B 仍是「將進站」；到 B → B「停靠中」、C「將進站」。
 * 資料只知道「停在某站」與「離開某站」，不知道車離下一站多近，所以不再有「進站中」。
 * 同一站有兩種標示時，停靠中 > 將進站。
 */
export function marksOf(count: number, spots: Pick<BusSpot, "at" | "onStop">[]): (Mark | undefined)[] {
  const marks: (Mark | undefined)[] = [];
  const put = (i: number, m: Mark) => {
    if (i < count && (!marks[i] || RANK[m] > RANK[marks[i]!])) marks[i] = m;
  };
  for (const s of spots) {
    if (s.onStop) put(s.at, "stop");
    put(s.at + 1, "soon");
  }
  return marks;
}

/** 同一位置的車合併成一個標示，帶車數 */
export function groupSpots(spots: Pick<BusSpot, "at" | "onStop">[]): Spot[] {
  const map = new Map<string, Spot>();
  for (const s of spots) {
    const k = `${s.at}-${s.onStop}`;
    const g = map.get(k);
    if (g) g.count++;
    else map.set(k, { at: s.at, onStop: s.onStop, count: 1 });
  }
  return [...map.values()];
}

/**
 * 站點總覽表格的列順序：把各路線在某方向的停靠站合併成一條。
 * 以停靠站最多的路線為骨幹；其他路線多出的站，插在它在自己路線上「下一站」之前
 * （沒有下一站就接在「上一站」之後），所以每條路線在表格裡都是由上往下行駛。
 */
export function mergedStops(routes: Route[], dir: Dir): string[] {
  const lists = routes.map((r) => stopsOf(r, dir)).sort((a, b) => b.length - a.length);
  const order = [...(lists[0] ?? [])];
  for (const list of lists.slice(1)) {
    list.forEach((s, i) => {
      if (order.includes(s)) return;
      const next = list.slice(i + 1).find((x) => order.includes(x));
      const prev = list.slice(0, i).reverse().find((x) => order.includes(x));
      if (next) order.splice(order.indexOf(next), 0, s);
      else if (prev) order.splice(order.indexOf(prev) + 1, 0, s);
      else order.push(s);
    });
  }
  return order;
}
