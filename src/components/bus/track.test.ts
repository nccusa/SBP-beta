import { describe, expect, it } from "vitest";
import { TRAIL, atRest, glideStep, step } from "./motion";
import { LEG_F, carOrigin, carTarget, trackCars, type Car } from "./track";
import type { BusSpot } from "./realtime";

const ys = [0, 50, 100, 150];
const LAST = 3;
let k = 0;
const track = (prev: Car[], next: BusSpot[], continuous = true) => trackCars(prev, next, LAST, continuous, () => ++k);
const stop = (id: string, at: number): BusSpot => ({ id, at, onStop: true });
const move = (id: string, at: number, f?: number): BusSpot => ({ id, at, onStop: false, f });

describe("認車", () => {
  it("同一個車號一直是同一台，超車、跳站也不會認錯", () => {
    const a = track([], [stop("A", 0), stop("B", 1)]).cur;
    const b = track(a, [stop("B", 1), move("A", 2)]);
    expect(b.gone).toEqual([]);
    expect(b.cur.find((c) => c.id === "A")!.key).toBe(a[0].key);
    expect(b.cur.find((c) => c.id === "B")!.key).toBe(a[1].key);
  });
  it("出現：起站是開進來，路上或第一筆資料是原地出現", () => {
    expect(track([], [stop("A", 0)]).cur[0].enter).toBe("start");
    expect(track([], [stop("A", 2)]).cur[0].enter).toBe("place");
    expect(track([], [stop("A", 0)], false).cur[0].enter).toBe("place");
  });
  it("消失：終點是開出去，路上或資料中斷是原地淡出", () => {
    const at = (s: BusSpot) => track([], [s]).cur;
    expect(track(at(stop("A", LAST)), []).gone[0].exit).toBe("end");
    expect(track(at(stop("A", 1)), []).gone[0].exit).toBe("lost");
    expect(track(at(stop("A", LAST)), [], false).gone[0].exit).toBe("lost");
  });
  it("推定停在起站的車由真的車接手", () => {
    const a = track([], [{ ...stop("parked-3", 0), presumed: true }]).cur;
    const b = track(a, [stop("A", 0)]);
    expect(b.cur[0]).toMatchObject({ id: "A", key: a[0].key });
    expect(b.gone).toEqual([]);
  });
  it("行駛中一律走到下一站（事件驅動，不跟 GPS 進度）；到站後停靠", () => {
    const a = track([], [move("A", 0, 0.6)]).cur;
    expect(a[0].f).toBe(LEG_F);
    expect(track(a, [move("A", 0, 0.5)]).cur[0].f).toBe(LEG_F);
    expect(track(a, [stop("A", 1)]).cur[0].f).toBeUndefined();
  });
});

describe("位置", () => {
  const car = (s: BusSpot, o: Partial<Car> = {}): Car => ({ ...s, key: 1, ...o });
  it("停靠在站上；行駛中在兩站之間，線連回剛離開的站", () => {
    expect(carTarget(car(stop("A", 1)), ys)).toEqual({ head: 50, tail: 50, a: 1 });
    expect(carTarget(car(move("A", 1, 0)), ys)).toEqual({ head: 50, tail: 50, a: 1 });
    expect(carTarget(car(move("A", 1, 1)), ys)).toEqual({ head: 100, tail: 50, a: 1 });
    expect(carTarget(car(move("A", 1)), ys).head).toBe(75);
  });
  it("開進來從起站上方，開出去到終點下方，訊號中斷留在原地", () => {
    expect(carOrigin(car(stop("A", 0), { enter: "start" }), ys).head).toBeLessThan(0);
    expect(carTarget(car(stop("A", LAST), { exit: "end" }), ys)).toMatchObject({ a: 0, head: 170 });
    expect(carTarget(car(stop("A", 1), { exit: "lost" }), ys)).toEqual({ head: 50, tail: 50, a: 0 });
  });
});

describe("滑行", () => {
  const glide = (want: number, ms: number, from = { x: 0, v: 0 }, to = 100) => {
    const out = [from];
    for (let t = 0; t < ms; t += 16) out.push(glideStep(out[out.length - 1], to, want, 0.016));
    return out;
  };
  it("速度平順：每格變化有限，停在目標上不越過、不回彈", () => {
    const g = glide(60, 4000);
    expect(g[g.length - 1]).toEqual({ x: 100, v: 0 });
    expect(Math.max(...g.map((s) => s.x))).toBeLessThanOrEqual(100);
    for (let i = 1; i < g.length; i++) expect(Math.abs(g[i].v - g[i - 1].v)).toBeLessThan(8);
  });
  it("快到目標時減速，不是全速撞停", () => {
    const g = glide(60, 4000);
    const i = g.findIndex((s) => s.x === 100);
    expect(Math.abs(g[i - 1].v)).toBeLessThan(10);
  });
});

describe("彈簧", () => {
  const run = (w: number, ms: number, from = { x: 0, v: 0 }, to = 100) => {
    const out = [from];
    for (let t = 0; t < ms; t += 16) out.push(step(out[out.length - 1], to, w, 0.016));
    return out;
  };
  it("線收進車裡：不衝過頭", () => {
    const r = run(TRAIL, 1500);
    expect(r[r.length - 1].x).toBeGreaterThan(95);
    expect(Math.max(...r.map((s) => s.x))).toBeLessThanOrEqual(100);
  });
  it("從背景回來（時間差很大）直接到位", () => expect(atRest(step({ x: 0, v: 50 }, 100, TRAIL, 60), 100, 0.1)).toBe(true));
  it("環線：停在終點的車接著停在起站時是同一顆，不是一顆淡出、一顆淡入", () => {
    const prev: Car[] = [{ id: "A", at: 9, onStop: true, key: 1 }];
    const { cur, gone } = trackCars(prev, [{ id: "B", at: 0, onStop: true }], 9, true, () => 2, true);
    expect(cur).toEqual([{ id: "B", at: 0, onStop: true, key: 1 }]);
    expect(gone).toEqual([]);
  });
});
