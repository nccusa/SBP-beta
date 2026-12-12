// 環線路線圖的計算：把一條路線畫成一圈，車的位置是「沿這一圈走了多長」。純函式，畫面在 LoopMap.tsx。
//
// 一圈的站（節點）編號和 vehicles.ts 的 loopPos 相同：
//   0 … T 去程（T 是折返站），T+1 … N 返程。N 和 0 都是行政大樓，畫在同一個點上。
import type { Route } from "@/data";
import type { BusSpot, Mark } from "./realtime";
import type { Car } from "./track";
import type { RouteVehicles } from "./vehicles";

type Pt = [x: number, y: number];
type Seg = { len: number; at: (t: number) => Pt; d: string; line?: [Pt, Pt] };
export type Loop = {
  /** SVG 路徑，從起站出發、繞一圈回到起站 */
  d: string;
  total: number;
  /** 第 0 … N 站在這一圈上的長度；最後一個等於 total */
  stops: number[];
  nodes: Pt[];
  /** 長度 → 座標；超過一圈會接回來 */
  at: (len: number) => Pt;
};

const line = (a: Pt, b: Pt): Seg => ({ len: Math.hypot(b[0] - a[0], b[1] - a[1]), at: (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d: `L${b}`, line: [a, b] });
/** 四分之一或半圓；角度以 π/2 為單位，0 在右、1 在下 */
const arc = ([cx, cy]: Pt, r: number, from: number, to: number): Seg => {
  const at = (t: number): Pt => {
    const a = ((from + (to - from) * t) * Math.PI) / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  return { len: (Math.abs(to - from) * Math.PI * r) / 2, at, d: `A${r},${r} 0 0 ${to > from ? 1 : 0} ${at(1)}` };
};

/** 節點都要落在直線段上，並依行駛順序給 */
function build(segs: Seg[], nodes: Pt[]): Loop {
  const total = segs.reduce((s, g) => s + g.len, 0);
  const locate = ([x, y]: Pt) => {
    let sum = 0;
    for (const g of segs) {
      if (g.line && g.len) {
        const [a, b] = g.line;
        const t = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / g.len ** 2;
        const [px, py] = g.at(t);
        if (t > -1e-6 && t < 1 + 1e-6 && Math.hypot(px - x, py - y) < 0.01) return sum + t * g.len;
      }
      sum += g.len;
    }
    throw new Error(`loop.ts：(${x}, ${y}) 不在環線的直線段上`);
  };
  return {
    d: `M${segs[0].at(0)}${segs.map((g) => g.d).join("")}Z`,
    total,
    stops: [...nodes.map(locate), total],
    nodes,
    at: (len) => {
      let rest = ((len % total) + total) % total;
      for (const g of segs) {
        if (rest <= g.len) return g.at(g.len ? rest / g.len : 0);
        rest -= g.len;
      }
      return segs[0].at(0);
    },
  };
}

/** 每個節點（0 … N-1）在站名清單的第幾列；去程、返程的同名站共用一列 */
export const rowsOf = (r: Route) => [...r.stops, ...r.down.slice(1, -1)].map((name) => r.stops.indexOf(name));

/** 側邊環線：起站在上邊中間、折返站在下邊中間，左軌去程往下、右軌返程往上 */
export function sideLoop(r: Route, ys: number[], xL: number, xR: number, c: number): Loop {
  const T = r.stops.length - 1;
  const [top, bot, xm] = [ys[0], ys[T], (xL + xR) / 2];
  const nodes = rowsOf(r).map((row, k): Pt => (k === 0 ? [xm, top] : k === T ? [xm, bot] : [k < T ? xL : xR, ys[row]]));
  return build(
    [
      line([xm, top], [xL + c, top]),
      arc([xL + c, top + c], c, -1, -2),
      line([xL, top + c], [xL, bot - c]),
      arc([xL + c, bot - c], c, 2, 1),
      line([xL + c, bot], [xR - c, bot]),
      arc([xR - c, bot - c], c, 1, 0),
      line([xR, bot - c], [xR, top + c]),
      arc([xR - c, top + c], c, 0, -1),
      line([xR - c, top], [xm, top]),
    ],
    nodes,
  );
}

/** 水平迴紋針：上軌去程往右、下軌返程往左，兩端是折返的彎。xL、xR 是左右兩邊的軌道 */
export function clipLoop(r: Route, xs: number[], top: number, bot: number, xL: number, xR: number, c: number): Loop {
  const T = r.stops.length - 1;
  const nodes = rowsOf(r).map((row, k): Pt => [xs[row], k <= T ? top : bot]);
  return build(
    [
      line([xs[0], top], [xR - c, top]),
      arc([xR - c, top + c], c, -1, 0),
      line([xR, top + c], [xR, bot - c]),
      arc([xR - c, bot - c], c, 0, 1),
      line([xR - c, bot], [xL + c, bot]),
      arc([xL + c, bot - c], c, 1, 2),
      line([xL, bot - c], [xL, top + c]),
      arc([xL + c, top + c], c, 2, 3),
      line([xL + c, top], [xs[0], top]),
    ],
    nodes,
  );
}

/** 兩個方向的車位置 → 一圈上的位置。停在折返站的車兩個方向都有，只留一台 */
export function loopSpots(r: Route, { spots }: RouteVehicles): BusSpot[] {
  const T = r.stops.length - 1;
  const N = T + r.down.length - 1;
  const all = [...spots.up, ...spots.down.filter((d) => !spots.up.some((u) => u.id === d.id)).map((s) => ({ ...s, at: s.at + T }))];
  // 起站和返程終點畫在同一點：真的有車停在那裡時，不再疊一台依班表推定的車
  return all.some((s) => s.at === N && s.onStop) ? all.filter((s) => !s.presumed) : all;
}

const RANK: Record<Mark, number> = { soon: 1, arriving: 2, stop: 3 };
/** 站名清單每一列的狀態。一列可能對應去程、返程兩個節點，取比較急的；同級看去程 */
export function rowMarks(r: Route, marks: (Mark | undefined)[]): ({ mark: Mark; node: number } | undefined)[] {
  const out: ({ mark: Mark; node: number } | undefined)[] = r.stops.map(() => undefined);
  [...rowsOf(r), 0].forEach((row, node) => {
    const mark = marks[node];
    if (mark && (!out[row] || RANK[mark] > RANK[out[row].mark])) out[row] = { mark, node };
  });
  return out;
}

/**
 * 車的目標：head 車、tail 剛離開的站、goal 這個方向的終點（車前方的線畫到這裡），都是沿圈的長度；a 是 1（在）或 0（不在）。
 * 行駛中的車照實際進度放在兩站之間（站心到站心，含轉角），不壓縮兩端：離站從站心起步、進站滑進站心，中間不會跳一段。
 */
export function loopTarget(c: Car, loop: Loop, T: number) {
  const N = loop.stops.length - 1;
  const from = loop.stops[c.at];
  const room = c.at < N ? loop.stops[c.at + 1] - from : 0;
  const head = c.onStop || c.at >= N ? from : from + room * (c.f ?? 0.5);
  if (c.exit) return { head, tail: from, goal: head, a: 0 };
  return { head, tail: from, goal: c.at < T ? loop.stops[T] : loop.total, a: 1 };
}
