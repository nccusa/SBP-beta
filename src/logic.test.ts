import { describe, expect, it } from "vitest";
import { BUS_DATA, HOLIDAYS, HOLIDAYS_UNTIL, INFO, TIMETABLES } from "./data";
import { DAYS, compute, dayOn, demandNow, demandPeriods, liveWindow, periodIndex, routesOn, seasonsOn, taipeiClock, timesOf, toMins, waitMins } from "./logic";
import { routeStatus, soonestRoute } from "./components/bus/model";

const [r1, r2, r3] = BUS_DATA.weekday;
const at = (t: string) => toMins(t);
const anyLive = (t: string, day: "weekday" | "weekend" = "weekday") => BUS_DATA[day].some((r) => liveWindow(r, at(t)));
const day = (t: string) => BUS_DATA.weekday.map((r) => ({ r, c: compute(r, DAYS.weekday, at(t)) }));

describe("抓即時資料的時段", () => {
  it("末班發車後繼續抓，讓最後一趟跑完", () => {
    expect(compute(r3, DAYS.weekday, at("23:04")).isClosed).toBe(true);
    for (const d of ["weekday", "weekend"] as const) {
      expect(anyLive("23:04", d)).toBe(true);
      expect(anyLive("23:25", d)).toBe(true);
      expect(anyLive("23:26", d)).toBe(false);
    }
  });
  it("半夜到首班前不抓", () => {
    for (const t of ["00:00", "03:00", "07:19"]) expect(anyLive(t)).toBe(false);
    expect(anyLive("07:20")).toBe(true);
    expect(anyLive("08:49", "weekend")).toBe(false);
    expect(anyLive("08:50", "weekend")).toBe(true);
  });
});

describe("1 路的時段", () => {
  const list = demandPeriods(INFO[0]);
  it("尖峰含開始、不含結束", () => {
    expect(demandNow(at("08:14")).mins).toBe(5);
    expect(demandNow(at("08:15")).mins).toBe(8);
    expect(list[periodIndex(list, at("08:15"))].peak).toBe(false);
  });
  it("時刻表與營運狀態的邊界一致", () => {
    for (let t = 0; t < 1440; t++) expect(periodIndex(list, t) >= 0).toBe(!compute(r1, DAYS.weekday, t).isClosed);
  });
  it("分得出尚未營運與末班已過", () => {
    expect(routeStatus(r1, compute(r1, DAYS.weekday, at("07:29")), at("07:29")).long).toBe("尚未營運");
    expect(routeStatus(r1, compute(r1, DAYS.weekday, at("17:56")), at("17:56")).long).toBe("末班已過");
  });
});

describe("下一班與排隊", () => {
  it("發車後 3 分鐘內仍算這一班", () => {
    expect(compute(r2, DAYS.weekday, at("07:53")).bus).toBe("07:50");
    expect(compute(r2, DAYS.weekday, at("07:54")).bus).toBe("08:20");
  });
  it("平日 17:50 起只有 3 路換到左側；假日都在左側", () => {
    expect(compute(r3, DAYS.weekday, at("17:49")).queue).toBe("右側隊伍");
    expect(compute(r3, DAYS.weekday, at("17:50")).queue).toBe("左側隊伍");
    expect(compute(r2, DAYS.weekday, at("18:00")).queue).toBe("右側隊伍");
    expect(compute(r1, DAYS.weekday, at("12:00")).queue).toBe("左側隊伍");
    for (const r of BUS_DATA.weekend) expect(compute(r, DAYS.weekend, at("12:00")).queue).toBe("左側隊伍");
  });
});

describe("最快來的路線", () => {
  it("剛開走的班次不算", () => expect(waitMins(r2, compute(r2, DAYS.weekday, at("12:22")), at("12:22"))).toBe(58));
  it("1 路用班距比，不會永遠第一", () => {
    expect(soonestRoute(day("10:19"), at("10:19"))).toBe("2");
    expect(soonestRoute(day("12:22"), at("12:22"))).toBe("1");
  });
  it("都收班時仍有預設值", () => expect(soonestRoute(day("23:30"), at("23:30"))).toBe("1"));
});

describe("臺北時間與假日", () => {
  it("不受執行環境時區影響", () => {
    expect(taipeiClock(Date.parse("2026-12-11T16:30:00Z"))).toEqual({ date: "2026-12-12", mins: 30, day: DAYS.weekend });
  });
  it("國定假日行駛假日班表", () => {
    expect(taipeiClock(Date.parse("2026-12-25T10:00:00+08:00")).day).toBe(DAYS.weekend);
    expect(taipeiClock(Date.parse("2026-12-24T10:00:00+08:00")).day).toBe(DAYS.weekday);
  });
  it("假日表只列星期一到五，且在涵蓋範圍內", () => {
    for (const d of HOLIDAYS) {
      expect([1, 2, 3, 4, 5], d).toContain(new Date(`${d}T00:00:00Z`).getUTCDay());
      expect(d <= HOLIDAYS_UNTIL, d).toBe(true);
    }
  });
});

describe("寒假與春節停駛（總務處 2026-12-18 公告）", () => {
  it("依日期自動換班表，春節後換回學期班表", () => {
    const days = { "2026-12-27": "weekend", "2026-12-28": "winter", "2027-01-01": "winter-weekend", "2027-01-02": "winter-weekend", "2027-02-03": "winter", "2027-02-04": "suspended-weekend", "2027-02-11": "suspended", "2027-02-12": "suspended", "2027-02-13": "weekend", "2027-02-15": "weekday" } as const;
    for (const [date, key] of Object.entries(days)) expect(dayOn(date), date).toBe(DAYS[key]);
    // 臺北時間午夜換
    expect(taipeiClock(Date.parse("2026-12-27T23:59:00+08:00")).day).toBe(DAYS.weekend);
    expect(taipeiClock(Date.parse("2026-12-28T00:00:00+08:00")).day).toBe(DAYS.winter);
    expect(seasonsOn("2027-02-03")).toEqual(["term", "winter"]);
    expect(seasonsOn("2027-02-04")).toEqual(["term"]);
  });
  it("黃底是 2 路、其餘 3 路，合起來是公告的 44 班", () => {
    const [two, three] = routesOn(DAYS.winter).map((r) => r.times!);
    expect(two).toEqual(["08:00", "08:20", "08:40", "09:00", "10:00", "11:00", "12:00", "13:00", "13:20", "14:00", "15:00", "16:00", "17:00", "17:20", "17:40", "18:00", "19:00"]);
    expect(two.length + three.length).toBe(44);
    const [two6, three6] = routesOn(DAYS["winter-weekend"]).map((r) => r.times!);
    // 週末與國定假日只差 19:00 改行駛 3 路（Sami 2026-12-24）
    expect(two6).toEqual(two.filter((t) => t !== "19:00"));
    expect(three6).toContain("19:00");
    expect([...two6, ...three6].sort()).toEqual([...two, ...three].sort());
  });
  it("停駛期間沒有下一班、不算收班", () => {
    for (const r of routesOn(DAYS.suspended)) {
      const c = compute(r, DAYS.suspended, at("12:00"));
      expect(c.isClosed).toBe(true);
      expect(routeStatus(r, c, at("12:00")).long).toBe("春節停駛");
    }
  });
});

it("班表卡的服務時間等於首末班", () => {
  for (const i of Object.values(TIMETABLES).flatMap((t) => [...t.info.weekday, ...t.info.weekend])) {
    if (!i.timesFrom) continue;
    const t = timesOf(i.timesFrom);
    expect([t[0], t[t.length - 1]]).toEqual(i.hours);
    expect([...t].sort()).toEqual(t);
  }
});
