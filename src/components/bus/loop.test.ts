import { describe, expect, it } from "vitest";
import { BUS_DATA } from "@/data";
import { simulate } from "@/loop/sim";
import { DAYS, compute } from "@/logic";
import { clipLoop, loopSpots, loopTarget, rowMarks, sideLoop } from "./loop";
import { marksOf } from "./realtime";
import { parkedBuses, routeVehicles } from "./vehicles";

const routes = BUS_DATA.weekday;
const [, r2, r3] = routes;
const shapes = routes.flatMap((r) => [
  [r, sideLoop(r, r.stops.map((_, i) => 49 + i * 64), 22, 84, 22)] as const,
  [r, clipLoop(r, r.stops.map((_, i) => 52 + i * 35), 34, 158, 28, 52 + (r.stops.length - 1) * 35 + 24, 24)] as const,
]);
const car = { id: "A", key: 1 };

describe("環線", () => {
  it("每一站都在線上、依行駛順序往前，繞完一圈回到起站", () => {
    for (const [r, l] of shapes) {
      expect(l.stops).toHaveLength(r.stops.length + r.down.length - 1);
      l.stops.forEach((s, k) => k && expect(s).toBeGreaterThan(l.stops[k - 1]));
      l.nodes.forEach(([x, y], k) => {
        const [px, py] = l.at(l.stops[k]);
        expect(Math.hypot(px - x, py - y)).toBeLessThan(0.01);
      });
    }
  });
  it("沿線前進時座標連續，不會跳", () => {
    for (const [, l] of shapes)
      for (let s = 0; s < l.total * 2; s++) {
        const [a, b] = [l.at(s), l.at(s + 1)];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1.01);
      }
  });
  it("車前方的線：去程到折返站，停在折返站就改畫返程", () => {
    const [, l] = shapes[4];
    expect(loopTarget({ ...car, at: 2, onStop: true }, l, 5).goal).toBe(l.stops[5]);
    expect(loopTarget({ ...car, at: 5, onStop: true }, l, 5).goal).toBe(l.total);
  });
  it("行駛中的車照實際進度放在站心之間：剛離站貼著站心、快到站貼著下一站心", () => {
    const [, l] = shapes[4];
    expect(loopTarget({ ...car, at: 2, onStop: false, f: 0 }, l, 5).head).toBeCloseTo(l.stops[2]);
    expect(loopTarget({ ...car, at: 2, onStop: false, f: 1 }, l, 5).head).toBeCloseTo(l.stops[3]);
  });
});

describe("環線上的車", () => {
  it("停在折返站的車只畫一台", () => {
    const v = routeVehicles(r3, [{ id: "A", no: "3", dir: "up", stop: r3.turn, onStop: true }]);
    expect(loopSpots(r3, v)).toEqual([{ id: "A", at: 5, onStop: true }]);
  });
  it("行政大樓已有返程的車停著時，不再疊推定的車", () => {
    const v = routeVehicles(r3, [
      { id: "A", no: "3", dir: "down", stop: "行政大樓", onStop: true },
      { id: "parked-3", no: "3", dir: "up", stop: "行政大樓", onStop: true, presumed: true },
    ]);
    expect(loopSpots(r3, v).map((s) => s.id)).toEqual(["A"]);
  });
  it("同名站共用一列：取比較急的狀態", () => {
    // 去程將到百年樓，返程的車正停在百年樓
    const rows = rowMarks(r3, marksOf(10, [{ at: 8, onStop: true }, { at: 0, onStop: true }]));
    expect(rows[1]).toEqual({ mark: "stop", node: 8 });
    expect(rows[0]).toEqual({ mark: "stop", node: 0 });
  });
});

describe("模擬資料", () => {
  it("照班表發車，每台車一路往前，不會憑空出現或在半路消失", () => {
    const trips = new Map<string, { end: number; path: number[]; seen: number }>();
    const [from, to] = [450, 800];
    for (let t = from; t < to; t += 0.1)
      for (const r of routes)
        for (const s of loopSpots(r, routeVehicles(r, simulate([r], t)))) {
          const trip = trips.get(s.id) ?? { end: r.stops.length + r.down.length - 2, path: [], seen: t };
          trip.path.push(s.at + (s.f ?? 0));
          trip.seen = t;
          trips.set(s.id, trip);
        }
    expect(trips.size).toBeGreaterThan(50);
    for (const [id, { end, path, seen }] of trips) {
      expect(path[0], id).toBe(0);
      path.forEach((p, i) => i && expect(p, id).toBeGreaterThanOrEqual(path[i - 1]));
      if (seen < to - 1) expect(path.at(-1), id).toBe(end);
    }
  });
});

it("發車的那一分鐘車已經開走，就不再補一台停著的車", () => {
  const computed = [{ r: r2, c: compute(r2, DAYS.weekday, 10 * 60 + 20) }];
  expect(parkedBuses(computed, null)).toHaveLength(1);
  expect(parkedBuses(computed, [{ id: "A", no: "2", dir: "up", stop: "行政大樓", onStop: false }])).toEqual([]);
});
