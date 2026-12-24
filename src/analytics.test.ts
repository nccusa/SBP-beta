import { describe, expect, it } from "vitest";
import { pageUrl, shouldTrack } from "./analytics";

const site = { hostname: "nccusa.tw", origin: "https://nccusa.tw", search: "" };
const sub = { hostname: "bus.nccusa.tw", origin: "https://bus.nccusa.tw", search: "" };

describe("流量統計", () => {
  it("只在正式網站、有評估 ID、非測試模式時才送", () => {
    expect(shouldTrack("G-ABC123", site)).toBe(true);
    expect(shouldTrack("", site)).toBe(false);
    expect(shouldTrack("G-ABC123", sub)).toBe(true);
    expect(shouldTrack("G-ABC123", { ...site, hostname: "localhost" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, hostname: "rnccu.github.io" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, hostname: "evilnccusa.tw" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, search: "?test=10:15" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, search: "?preview" })).toBe(false);
  });

  it("網址換成畫面路徑，只留 utm_ 參數", () => {
    const loc = { ...site, search: "?utm_source=ig&onboarding" };
    expect(pageUrl("route-1", loc, true)).toBe("https://nccusa.tw/SBP-beta/route-1?utm_source=ig");
    expect(pageUrl("home", loc, false)).toBe("https://nccusa.tw/SBP-beta/");
    expect(pageUrl("route-1", sub, false)).toBe("https://bus.nccusa.tw/route-1");
  });
});
