// 檢查的案例：每個畫面、每個操作單獨做一次，再讓每一個操作在每個時間點被另一個打斷。
import type { Dir } from "@/data";
import { STOP_COORDS, type LatLon } from "@/geo";
import type { Bus } from "@/preview/world";

const at = (stop: string, onStop: boolean, no: string, dir: Dir = "up"): Bus => ({ id: `${no}${dir}`, no, dir, stop, onStop });
const BUSES: Bus[] = [at("百年樓", true, "1"), at("藝文中心", true, "2"), at("好漢坡", false, "2", "down"), at("百年樓", false, "3")];

export type StartState = { hash?: string; buses: Bus[]; geo?: boolean; pos?: LatLon | null; guide?: boolean; /** 抓不到即時位置 */ down?: boolean; scroll?: string; /** 先按這個，走完才開始 */ via?: Tap; /** 位置多久後才查到 */ delay?: number; /** 剛打開就開始，不等進場演完 */ early?: boolean };
export const START = {
  home: { buses: BUSES },
  "home-low": { buses: BUSES, scroll: 'ul.numo-card a[href="#route-2"]' },
  route: { hash: "route-3", buses: BUSES },
  "route-low": { hash: "route-2", buses: BUSES, scroll: "details summary" },
  info: { hash: "info", buses: BUSES },
  // 從班表與規定再進路線頁：返回要回到班表與規定
  "info-route": { hash: "info", buses: BUSES, via: "route1" },
  guide: { hash: "info", buses: BUSES, guide: true },
  down: { buses: BUSES, down: true },
  // 剛打開，第一次抓就失敗：提示這時才出現
  failing: { buses: BUSES, down: true, early: true },
  // 剛打開，還在等位置決定方向；0.5 秒後查到，要換成返程
  locating: { buses: BUSES, geo: true, pos: STOP_COORDS["山居學習中心"], delay: 500, early: true },
} satisfies Record<string, StartState>;
export type Start = keyof typeof START;

const dir = (n: number) => `main [role="radiogroup"] [role="radio"]:nth-of-type(${n})`;
type How = { none: true } | { online: true } | { tap: string } | { swipe: true } | { wheel: true } | { buses: Bus[] } | { place: LatLon | null };
export const TAPS = {
  /** 只是等 */
  idle: { none: true },
  /** 觸控板剛滑過，還有慣性 */
  wheel: { wheel: true },
  route1: { tap: 'a[href="#route-1"]' },
  route2: { tap: 'a[href="#route-2"]' },
  route3: { tap: 'a[href="#route-3"]' },
  info: { tap: 'a[href="#info"]' },
  back: { tap: 'header button[aria-label="返回"], header button[aria-label="Back"]' },
  /** iPhone 側滑返回：系統自己演，網站要直接換好 */
  swipe: { swipe: true },
  second: { tap: dir(2) },
  first: { tap: dir(1) },
  lang: { tap: "button:has([data-lang-face])" },
  fold: { tap: "details summary" },
  next: { tap: "main > div:last-child button" },
  leave: { buses: [at("百年樓", false, "1"), at("藝文中心", false, "2"), at("藝文中心", true, "2", "down"), at("藝文中心", true, "3")] },
  lost: { buses: [] },
  /** 又抓得到了 */
  online: { online: true },
  here: { place: STOP_COORDS["好漢坡"] },
} satisfies Record<string, How>;
export type Tap = keyof typeof TAPS;

/** steps：做什麼、做完等多久（ms）再做下一個 */
export type Case = { name: string; start: Start; steps: [Tap, number][] };

/** 每個畫面能做的事 */
const ON: Record<Start, Tap[]> = {
  home: ["route2", "second", "lang", "leave", "lost"],
  "home-low": ["route2", "info", "leave"],
  route: ["back", "second", "leave", "lost"],
  "route-low": ["fold"],
  info: ["back", "second", "lang", "route1"],
  "info-route": ["back"],
  guide: ["next", "lang"],
  locating: ["idle"],
  down: ["online", "second"],
  failing: ["idle"],
};
/** 做了 a 之後，畫面上有什麼可以拿來打斷它 */
const after = (start: Start, a: Tap): Tap[] => {
  const where = a === "back" ? (start === "info-route" ? "info" : "home") : a === "route1" || a === "route2" ? "route" : a === "info" ? "info" : start;
  return { home: ["route2", "route3", "second", "first", "lang", "leave"], "home-low": ["route3", "info", "leave"], route: ["back", "second", "first", "leave"], "route-low": ["fold", "leave"], "info-route": [], info: ["back", "route1", "second", "first", "lang", "leave"], guide: ["next", "lang"], down: ["online", "route2", "second", "lang"], failing: ["online", "route2", "second", "lang"], locating: ["route2", "lang", "second", "leave", "here"] }[where] as Tap[];
};
/** 打斷的時間點：剛開始、換字那一刻前後、快到了、剛結束 */
export const TIMES = [50, 220, 300, 480, 680];

export function cases(times = TIMES): Case[] {
  const out: Case[] = [];
  for (const start of Object.keys(START) as Start[]) {
    for (const a of ON[start]) {
      out.push({ name: `${start} ${a}`, start, steps: [[a, 0]] });
      // 假日沒有 1 路：等切換走完就沒有這個連結可以按，沒有對照
      for (const b of after(start, a).filter((b) => !(a === "second" && b === "route1"))) for (const t of times) out.push({ name: `${start} ${a} @${t} ${b}`, start, steps: [[a, t], [b, 0]] });
    }
  }
  for (const t of times) {
    out.push({ name: `home-low route2 @${t} swipe`, start: "home-low", steps: [["route2", t], ["swipe", 0]] });
    out.push({ name: `home-low wheel route2 @${t} swipe`, start: "home-low", steps: [["wheel", 20], ["route2", t], ["swipe", 0]] });
    out.push({ name: `home-low wheel route2 @${t} back`, start: "home-low", steps: [["wheel", 20], ["route2", t], ["back", 0]] });
    out.push({ name: `info route1 @${t} swipe`, start: "info", steps: [["route1", t], ["swipe", 0]] });
  }
  // 連按
  for (const t of [80, 180]) {
    out.push({ name: `方向連按 @${t}`, start: "home", steps: [["second", t], ["first", t], ["second", t], ["first", 0]] });
    out.push({ name: `路線頁方向連按 @${t}`, start: "route", steps: [["second", t], ["first", t], ["second", 0]] });
    out.push({ name: `平日假日連按 @${t}`, start: "info", steps: [["second", t], ["first", t], ["second", 0]] });
    out.push({ name: `語言連按 @${t}`, start: "home", steps: [["lang", t], ["lang", t], ["lang", 0]] });
    out.push({ name: `開關連按 @${t}`, start: "home-low", steps: [["route2", t], ["back", t], ["route2", t], ["back", 0]] });
  }
  return out;
}

/** 亂按：每個種子一串固定的操作與間隔，同一個種子每次都一樣 */
export function wild(seed: number): Case {
  let x = seed * 2654435761;
  const pick = (n: number) => {
    x = Math.imul(x ^ (x >>> 15), 2246822519) + 1;
    return ((x ^ (x >>> 13)) >>> 0) % n;
  };
  const starts: Start[] = ["home", "home-low", "route", "route-low", "info", "guide", "locating", "down"];
  const taps: Tap[] = ["route2", "route3", "info", "back", "second", "first", "lang", "leave", "lost", "online", "here", "fold", "next", "back", "second", "first", "swipe"];
  const start = starts[pick(starts.length)];
  return { name: `亂按 ${seed}`, start, steps: Array.from({ length: 5 }, () => [taps[pick(taps.length)], 30 + pick(420)]) };
}
