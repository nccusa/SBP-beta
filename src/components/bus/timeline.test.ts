import { describe, expect, it } from "vitest";
import { LegPlayer, bezier } from "./timeline";
import { TUNING } from "./tuning";

describe("時間線", () => {
  it("離站：藍點縮回、藍線在 drive 時間內從出發站畫到下一站", () => {
    const p = new LegPlayer(0);
    p.depart(0, 100);
    const a = p.step(0);
    expect(a.dot).toBe(1);
    expect(a.line).toBe(1);
    let last = a;
    for (let i = 0; i < 60; i++) last = p.step(70); // 4.2 秒
    expect(last.head).toBeCloseTo(100, 5);
    expect(last.dotAt).toBe(0);
  });

  it("到站：藍線補完，藍點長出（回彈會超過 1），外圈 seq 加一，藍線收回到 0", () => {
    const p = new LegPlayer(0);
    p.depart(0, 100);
    for (let i = 0; i < 10; i++) p.step(100);
    p.arrive();
    let x = p.step(16);
    while (x.seq === 0) x = p.step(16);
    expect(x.dotAt).toBe(100);
    expect(x.seq).toBe(1);
    let peak = 0;
    for (let i = 0; i < 80; i++) peak = Math.max(peak, p.step(16).dot);
    expect(peak).toBeGreaterThan(1);
    for (let i = 0; i < 80; i++) x = p.step(16);
    expect(x.dot).toBeCloseTo(1, 2);
    expect(x.line).toBe(0);
  });

  it("沒有行駛過程的跳站直接停靠，不演", () => {
    const p = new LegPlayer(0);
    p.snap(50);
    const x = p.step(0);
    expect(x.dotAt).toBe(50);
    expect(x.dot).toBeCloseTo(1, 5);
    expect(x.seq).toBe(0);
  });

  it("第一次看到就在路上：直接是行駛中，線畫滿、藍點不在出發站、下一站淡藍，之後到站照常演", () => {
    const p = new LegPlayer(0);
    p.cruise(0, 80);
    const a = p.step(16);
    expect(a.head).toBe(80);
    expect(a.tail).toBe(0);
    expect(a.line).toBe(1);
    expect(a.dot).toBe(0);
    expect(a.pale).toBe(1);
    p.arrive();
    let q = a;
    for (let t = 0; t < 2000; t += 16) q = p.step(16);
    expect(q.seq).toBe(1);
    expect(q.dotAt).toBe(80);
    expect(q.line).toBe(0);
  });

  it("bezier 的端點正確", () => {
    const e = bezier(0.34, 1.54, 0.64, 1);
    expect(e(0)).toBeCloseTo(0, 3);
    expect(e(1)).toBeCloseTo(1, 3);
    expect(TUNING.drive).toBe(4.2);
  });
});

describe("時間線（bar：Figma realtimeBusState）", () => {
  const bar = { len: 34, bounds: [0, 160] as [number, number] };
  it("停靠是穿過站點的短條；起站只留下半", () => {
    const p = new LegPlayer(80, bar);
    p.snap(80);
    const a = p.step(16);
    expect(a.tail).toBe(63);
    expect(a.head).toBe(97);
    const q = new LegPlayer(0, bar);
    q.snap(0);
    const b = q.step(16);
    expect(b.tail).toBe(0);
    expect(b.head).toBe(17);
  });
  it("離站：短條滑到路段正中間，停在那裡", () => {
    const p = new LegPlayer(0, bar);
    p.snap(0);
    p.depart(0, 80);
    let x = p.step(0);
    for (let i = 0; i < 100; i++) x = p.step(70);
    expect((x.tail + x.head) / 2).toBeCloseTo(40, 5);
    expect(x.head - x.tail).toBeCloseTo(34, 5);
    expect(x.dot).toBe(0);
  });
  it("到站：藍條滑進下一站，藍點長出、seq 加一", () => {
    const p = new LegPlayer(0, bar);
    p.cruise(0, 80);
    p.step(16);
    p.arrive();
    let x = p.step(16);
    while (x.seq === 0) x = p.step(16);
    for (let i = 0; i < 80; i++) x = p.step(16);
    expect(x.dotAt).toBe(80);
    expect(x.tail).toBe(63);
    expect(x.head).toBe(97);
    expect(x.dot).toBeCloseTo(1, 2);
  });
  it("整趟只往前移動：中心、頭尾都不倒退，中途收到到站也一樣", () => {
    for (const early of [0, 700, 2000, 6000]) {
      const p = new LegPlayer(0, bar);
      p.snap(0);
      p.depart(0, 80);
      let x = p.step(0);
      for (let t = 0; t < early + 3000; t += 16) {
        if (t >= early) p.arrive();
        const n = p.step(16);
        expect(n.center).toBeGreaterThanOrEqual(x.center);
        expect(n.tail).toBeGreaterThanOrEqual(x.tail);
        expect(n.head).toBeGreaterThanOrEqual(x.head);
        x = n;
      }
      expect(x.center).toBe(80);
    }
  });
});
