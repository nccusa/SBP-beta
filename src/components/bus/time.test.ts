import { expect, it } from "vitest";
import { TUNING } from "./tuning";
import { TIME } from "./time";

it("元件不自己寫動畫時間", () => {
  const files = import.meta.glob(["@/components/**/*.tsx", "@/screens/**/*.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const bad = Object.entries(files).flatMap(([f, src]) => (src.match(/duration-\d+|duration: \d+|animate-\[[^\]]*\d+m?s/g) ?? []).map((m) => `${f} ${m}`));
  expect(bad).toEqual([]);
});

it("公車的動畫也用同一組時間", () => {
  const { shrink, paleFade, grow, retract, rippleDur, drive } = TUNING;
  expect([shrink, paleFade]).toEqual([TIME.fade, TIME.fade]);
  expect([grow, retract, rippleDur, drive * 1000]).toEqual([TIME.move, TIME.move, TIME.move, TIME.move]);
});
