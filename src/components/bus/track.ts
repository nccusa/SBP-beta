// 前後兩次資料之間：哪一台是哪一台、從哪裡來、往哪裡去。純函式，畫面（BusMarker.tsx）與開發用檢視頁共用。
import type { BusSpot } from "./realtime";

/** 車怎麼出現：start 從起站上方開進來；place 在原地出現（第一筆資料、或訊號恢復，不知道它從哪來） */
export type Enter = "start" | "place";
/** 車怎麼消失：end 從終點下方開出去；lost 原地淡出（訊號中斷，不知道它去哪） */
export type Exit = "end" | "lost";
export type Car = BusSpot & { key: number; enter?: Enter; exit?: Exit };

/** 沿路線的進度：停在第 i 站 = i，行駛在第 i 站與下一站之間 = i + 0.5（只用來比前後） */
export const progressOf = (s: Pick<BusSpot, "at" | "onStop">) => s.at + (s.onStop ? 0 : 0.5);

/**
 * 用車號把這次的車接到上次的車。
 * last：這個方向最後一站的索引。continuous：上一次也有即時資料；
 * 沒有的話（第一筆、或剛從中斷恢復）不能說車是「剛開進來」或「剛開走」。
 */
export function trackCars(prev: Car[], next: BusSpot[], last: number, continuous: boolean, newKey: () => number, loop = false): { cur: Car[]; gone: Car[] } {
  const pool = [...prev];
  const take = (f: (p: Car) => boolean) => {
    const i = pool.findIndex(f);
    return i < 0 ? undefined : pool.splice(i, 1)[0];
  };
  const matched = next.map((s) => [s, take((p) => p.id === s.id)] as const);
  const cur = matched.map(([s, same]): Car => {
    // 依班表推定停在起站的車，等真的車回報了就由它接手，不是一台消失、另一台出現
    // 環線的起站和返程終點是同一點：停在終點的車和接著停在起站的車畫成同一顆，不是一顆淡出、一顆淡入
    const p = same ?? (s.at === 0 ? (take((q) => !!q.presumed) ?? (loop ? take((q) => q.at === last && q.onStop && !next.some((n) => n.id === q.id)) : undefined)) : undefined);
    if (!p) return { ...s, key: newKey(), enter: continuous && s.at === 0 ? "start" : "place" };
    // GPS 會飄：同一段路上只往前，不倒退
    const sameLeg = p.at === s.at && !p.onStop && !s.onStop;
    const f = sameLeg && s.f !== undefined && p.f !== undefined ? Math.max(p.f, s.f) : (s.f ?? (sameLeg ? p.f : undefined));
    return { ...s, f, key: p.key };
  });
  const gone = pool.map((p): Car => ({ ...p, exit: continuous && progressOf(p) >= last - 0.5 ? "end" : "lost" }));
  return { cur, gone };
}

/** 開進來、開出去時在線外多遠（px） */
const OUTSIDE = 20;

/**
 * 一台車的目標畫面：head 車身、tail 線尾（剛離開的站），單位 px；a 是 1（在）或 0（不在）。
 * ys：各站中心。gap：車和站至少隔多遠，行駛中不會貼在站上被看成停靠。
 */
export function carTarget(c: Car, ys: number[], gap: number): { head: number; tail: number; a: number } {
  const last = ys.length - 1;
  if (c.exit === "end") return { head: ys[last] + OUTSIDE, tail: ys[last] + OUTSIDE, a: 0 };
  const a = c.exit ? 0 : 1;
  const y = ys[c.at];
  if (c.onStop || c.at >= last) return { head: y, tail: y, a };
  const room = ys[c.at + 1] - y - 2 * gap;
  return { head: y + gap + room * (c.f ?? 0.5), tail: y, a };
}

/** 車剛出現時從哪裡開始 */
export function carOrigin(c: Car, ys: number[], gap: number): { head: number; tail: number; a: number } {
  if (c.enter === "start") return { head: ys[0] - OUTSIDE, tail: ys[0] - OUTSIDE, a: 0 };
  return { ...carTarget(c, ys, gap), a: c.enter ? 0 : 1 };
}
