import { describe, expect, it } from "vitest";
import { BUS_DATA } from "./data";
import { etaText, routeEtas, secOfDay, segSec } from "./eta";
import type { LiveBus } from "./live";

const [r1, r2, r3] = BUS_DATA.weekday;
const S = (t: string) => secOfDay(`2026-12-17 ${t}`);
// 站間秒數會被每天的進出站紀錄重算（segments.json），預期值一律由 segSec 算，不寫死秒數
const seg = (...stops: string[]) => stops.slice(1).reduce((t, s, i) => t + segSec(stops[i], s), 0);
const bus = (o: Partial<LiveBus>): LiveBus => ({ id: "A", no: "2", dir: "up", stop: "行政大樓", onStop: true, ...o });

describe("預計到站", () => {
  it("停在起站：從班表發車時間起算，去程第一站不給", () => {
    const e = routeEtas(r2, [bus({})], S("18:08:00"));
    expect(e.up[0]).toBeNull();
    expect(e.up[1]).toBe(S("18:10:00") + seg("行政大樓", "百年樓")); // 18:10 發車＋第一段
    expect(e.up[3]).toBe(S("18:10:00") + seg("行政大樓", "百年樓", "藝文中心", "好漢坡"));
  });
  it("離站：從離站事件的時間起算", () => {
    const e = routeEtas(r2, [bus({ onStop: false, stop: "百年樓", since: "2026-12-17 18:11:00" })], S("18:11:30"));
    expect(e.up[2]).toBe(S("18:11:00") + seg("百年樓", "藝文中心"));
    // 起站後面沒有車：看下一班（19:10）
    expect(e.up[1]).toBe(S("19:10:00") + seg("行政大樓", "百年樓"));
  });
  it("折返站兩個方向同一個時間；返程接著算", () => {
    const e = routeEtas(r3, [bus({ no: "3", onStop: false, stop: "好漢坡", since: "2026-12-17 18:20:00" })], S("18:20:00"));
    const turn = r3.stops.length - 1;
    expect(e.up[turn]).toBe(e.down[0]);
    expect(e.down[1]).toBe(e.down[0]! + seg("山居學習中心", "好漢坡"));
  });
  it("多台車取最快到的", () => {
    const e = routeEtas(r2, [bus({ id: "A", onStop: false, stop: "行政大樓", since: "2026-12-17 18:00:00" }), bus({ id: "B", onStop: true, stop: "藝文中心", since: "2026-12-17 18:05:00" })], S("18:05:10"));
    expect(e.up[3]).toBe(S("18:05:00") + seg("藝文中心", "好漢坡")); // B 在前面，A 就算預計時間已過也排在 B 後面
    expect(e.up[2]).toBe(S("18:00:00") + seg("行政大樓", "百年樓", "藝文中心"));
  });
  it("1 路沒有班表：沒有車就不推算", () => {
    const e = routeEtas(r1, [], S("10:00:00"));
    expect([...e.up, ...e.down].every((x) => x === null)).toBe(true);
  });
  it("字：最少 1 分、不顯示負數，一小時以上給時刻", () => {
    expect(etaText(S("10:00:30"), S("10:00:00"))).toEqual({ big: "1", small: "分後進站" });
    expect(etaText(S("09:59:00"), S("10:00:00"))).toEqual({ big: "1", small: "分後進站" });
    expect(etaText(S("10:05:01"), S("10:00:00")).big).toBe("6");
    expect(etaText(S("11:10:50"), S("10:00:00"))).toEqual({ big: "11:10", small: "進站" });
  });
});
