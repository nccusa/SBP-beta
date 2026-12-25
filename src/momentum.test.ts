import { expect, it } from "vitest";
import { userWheel } from "./momentum";

/** 每 16ms 一個、逐漸變慢的慣性；merge：每幾個併成一個（畫面忙的時候） */
function inertia(start: number, merge: (i: number) => number = () => 1) {
  const out: [number, number][] = [];
  let d = start;
  for (let i = 0; d >= 1; ) {
    let sum = 0;
    const n = merge(i);
    for (let k = 0; k < n && d >= 1; k++, i++, d *= 0.955) sum += d;
    out.push([sum, i * 16]);
  }
  return out;
}
const first = (events: [number, number][]) => {
  const user = userWheel();
  return events.findIndex(([d, t]) => user(d, t));
};

it("慣性不會被當成使用者又滑了一次", () => {
  expect(first(inertia(60))).toBe(-1);
  expect(first(inertia(150))).toBe(-1);
});

it("畫面忙、事件被併成一個時也一樣", () => {
  expect(first(inertia(80, (i) => (i % 20 < 10 ? 1 : 7)))).toBe(-1);
});

it("使用者再滑一次、往反方向滑、一直轉滾輪，都認得出來", () => {
  const tail = inertia(20);
  const end = tail.at(-1)![1];
  const again = Array.from({ length: 12 }, (_, i): [number, number] => [20, end + (i + 1) * 16]);
  expect(first([...tail, ...again])).toBeGreaterThanOrEqual(tail.length);
  expect(first([[30, 0], [28, 16], [-5, 32]])).toBe(2);
  expect(first(Array.from({ length: 20 }, (_, i): [number, number] => [100, i * 100]))).toBeGreaterThan(0);
});
