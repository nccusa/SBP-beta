import { expect, it } from "vitest";
import { STOP } from "../src/stops";
import { makeRecorder, median, merge } from "./collect";

const id = (no: string, dir: "up" | "down", name: string) => String([...STOP].find(([, s]) => s.no === no && s.dir === dir && s.name === name)![0]);
const ev = (no: string, dir: "up" | "down", name: string, on: boolean, t: string, bus = "A") => ({ BusID: bus, StopID: id(no, dir, name), CarOnStop: on ? "1" : "0", DataTime: `2026-12-18 ${t}` });

it("抵達 A 到抵達下一站 B 是一筆樣本；起站從離站起算；漏掉的段不算", () => {
  const r = makeRecorder();
  r.feed(ev("2", "up", "行政大樓", true, "08:00:00"));
  r.feed(ev("2", "up", "行政大樓", false, "08:20:05"));
  r.feed(ev("2", "up", "百年樓", true, "08:20:55"));
  r.feed(ev("2", "up", "百年樓", true, "08:20:55")); // 同一筆重複出現
  r.feed(ev("2", "up", "百年樓", false, "08:21:00"));
  r.feed(ev("2", "up", "藝文中心", true, "08:21:10"));
  r.feed(ev("2", "up", "自強一二三舍", true, "08:23:00")); // 漏了好漢坡
  r.feed(ev("2", "up", "山居學習中心", true, "08:24:20"));
  expect(r.samples).toEqual({ "行政大樓>百年樓": [50], "百年樓>藝文中心": [15], "自強一二三舍>山居學習中心": [80] });
});

it("2 路有的站段只收 2 路；2 路沒有的才收其他路線", () => {
  const r = makeRecorder();
  r.feed(ev("3", "up", "行政大樓", false, "08:10:00", "B"));
  r.feed(ev("3", "up", "百年樓", true, "08:11:00", "B"));
  r.feed(ev("3", "up", "山居學習中心", true, "08:15:00", "B"));
  r.feed(ev("3", "down", "好漢坡", true, "08:18:00", "B"));
  expect(r.samples).toEqual({ "山居學習中心>好漢坡": [180] });
});

it("每段留最近 60 筆、取中位數", () => {
  expect(median([10, 50, 20])).toBe(20);
  const f = merge({ updated: null, segments: { "A>B": { sec: 1, n: 60, recent: Array(60).fill(1) } } }, { "A>B": [100, 100] }, "now");
  expect(f.segments["A>B"].n).toBe(60);
  expect(f.segments["A>B"].recent.slice(-2)).toEqual([100, 100]);
});
