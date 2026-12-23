import { expect, it } from "vitest";
import { STOP } from "../src/stops";
import { isHoliday, periodOf, report } from "./analyze";
import { makeRecorder, merge, siteSamples } from "./collect";
import { median, mergeCsv, parseCsv, segmentsOf, tripsOf } from "./events";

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
  expect(siteSamples(r.events)).toEqual({ "行政大樓>百年樓": [50], "百年樓>藝文中心": [15], "自強一二三舍>山居學習中心": [80] });
});

it("2 路有的站段只收 2 路；2 路沒有的才收其他路線", () => {
  const r = makeRecorder();
  r.feed(ev("3", "up", "行政大樓", false, "08:10:00", "B"));
  r.feed(ev("3", "up", "百年樓", true, "08:11:00", "B"));
  r.feed(ev("3", "up", "山居學習中心", true, "08:15:00", "B"));
  r.feed(ev("3", "down", "好漢坡", true, "08:18:00", "B"));
  expect(siteSamples(r.events)).toEqual({ "山居學習中心>好漢坡": [180] });
});

it("每段留最近 60 筆、取中位數", () => {
  expect(median([10, 50, 20])).toBe(20);
  const f = merge({ updated: null, segments: { "A>B": { sec: 1, n: 60, recent: Array(60).fill(1) } } }, { "A>B": [100, 100] }, "now");
  expect(f.segments["A>B"].n).toBe(60);
  expect(f.segments["A>B"].recent.slice(-2)).toEqual([100, 100]);
});

/** 3 路一趟：08:10:00 離開行政大樓，08:14:00 到山居，08:19:00 回到行政大樓 */
const trip3 = () => {
  const r = makeRecorder();
  r.feed(ev("3", "up", "行政大樓", true, "08:00:00"));
  r.feed(ev("3", "up", "行政大樓", false, "08:10:00"));
  r.feed(ev("3", "up", "百年樓", true, "08:11:00"));
  r.feed(ev("3", "up", "山居學習中心", true, "08:14:00"));
  r.feed(ev("3", "up", "山居學習中心", false, "08:14:40"));
  r.feed(ev("3", "down", "好漢坡", true, "08:17:00"));
  r.feed(ev("3", "down", "行政大樓", true, "08:19:00"));
  return r.events;
};

it("三條路線的紀錄都留下，各自算站間", () => {
  expect(segmentsOf(trip3()).map((s) => [s.no, s.key, s.sec])).toEqual([["3", "行政大樓>百年樓", 60], ["3", "山居學習中心>好漢坡", 180]]);
});

it("整趟：離開行政大樓到回到行政大樓，中間漏站沒關係；沒有開頭或中途換路線不算", () => {
  expect(tripsOf(trip3()).map(({ no, total, up, down }) => ({ no, total, up, down }))).toEqual([{ no: "3", total: 540, up: 240, down: 300 }]);
  expect(tripsOf(trip3().slice(2))).toEqual([]);
  const mixed = trip3();
  mixed[3] = { ...mixed[3], no: "2" };
  expect(tripsOf(mixed)).toEqual([]);
});

it("1 路折返站有去、返程兩個站牌，算同一次停靠", () => {
  const r = makeRecorder();
  r.feed(ev("1", "up", "行政大樓", false, "09:00:00"));
  r.feed(ev("1", "up", "好漢坡", true, "09:02:00"));
  r.feed(ev("1", "down", "好漢坡", true, "09:02:30"));
  r.feed(ev("1", "down", "藝文中心", true, "09:03:30"));
  r.feed(ev("1", "down", "行政大樓", true, "09:05:00"));
  expect(segmentsOf(r.events).map((s) => s.sec)).toEqual([90]);
  expect(tripsOf(r.events)[0]).toMatchObject({ total: 300, up: 120, down: 180 });
});

it("紀錄檔：重複的只留一筆、依時間排序，寫出再讀回不變", () => {
  const evs = trip3();
  const csv = mergeCsv(mergeCsv("", evs.slice(3)), evs.slice(0, 5));
  expect(parseCsv("2026-12-18", csv)).toEqual(evs);
});

it("時段與平假日", () => {
  expect(["07:30:00", "12:59:59", "13:00:00", "18:39:59", "18:40:00", "23:20:00"].map(periodOf)).toEqual([0, 0, 1, 1, 2, 2]);
  expect(["2026-12-23", "2026-12-25", "2026-12-26"].map(isHoliday)).toEqual([false, true, true]);
  expect(report(trip3())).toContain("| 3 路來回 | 9:00（1）※ | — | — | — |");
});
