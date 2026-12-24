import { describe, expect, it } from "vitest";
import { pageUrl, shouldTrack } from "./analytics";

const site = { hostname: "shuttdule.nccusa.tw", origin: "https://shuttdule.nccusa.tw", search: "" };

describe("流量統計", () => {
  it("只在正式網站、有評估 ID、非測試模式時才送", () => {
    expect(shouldTrack("G-ABC123", site)).toBe(true);
    expect(shouldTrack("", site)).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, hostname: "nccusa.tw" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, hostname: "localhost" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, search: "?test=10:15" })).toBe(false);
    expect(shouldTrack("G-ABC123", { ...site, search: "?preview" })).toBe(false);
  });

  it("網址換成畫面路徑，只留 utm_ 參數", () => {
    const loc = { ...site, search: "?utm_source=ig&onboarding" };
    expect(pageUrl("route-1", loc, true)).toBe("https://shuttdule.nccusa.tw/route-1?utm_source=ig");
    expect(pageUrl("home", loc, false)).toBe("https://shuttdule.nccusa.tw/");
  });

  it("切換網域期間，舊網址照原本的路徑統計", () => {
    const old = { hostname: "rnccu.github.io", origin: "https://rnccu.github.io", search: "" };
    expect(shouldTrack("G-ABC123", old)).toBe(true);
    expect(pageUrl("route-1", old, true)).toBe("https://rnccu.github.io/SBP-beta/route-1");
  });
});
