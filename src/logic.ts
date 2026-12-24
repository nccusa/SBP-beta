import { BUS_DATA, HOLIDAYS, HOLIDAYS_UNTIL, INFO, SUSPENDED, TIMETABLES, WINTER, type DayKind, type Info, type Route, type Season } from "./data";

export const toMins = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
export const pad = (n: number) => String(n).padStart(2, "0");
export const fmt = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

/** 今天照哪一份班表。春節停駛那幾天 season 是 term：寒假班表已經結束，要看的是恢復行駛後的學期班表 */
export type Day = { kind: DayKind; season: Season; suspended: boolean };
/** 每一種日子只有一個物件，換分鐘時不會讓畫面以為換了一天。測試模式的 &day= 也用這些名稱 */
export const DAYS = {
  weekday: { kind: "weekday", season: "term", suspended: false },
  weekend: { kind: "weekend", season: "term", suspended: false },
  winter: { kind: "weekday", season: "winter", suspended: false },
  "winter-weekend": { kind: "weekend", season: "winter", suspended: false },
  suspended: { kind: "weekday", season: "term", suspended: true },
  "suspended-weekend": { kind: "weekend", season: "term", suspended: true },
} satisfies Record<string, Day>;
export type DayKey = keyof typeof DAYS;
export const dayParam = (v: string | null): DayKey => (v && Object.hasOwn(DAYS, v) ? (v as DayKey) : "weekday");

const within = (date: string, r: { from: string; until: string }) => date >= r.from && date <= r.until;
export function dayOn(date: string): Day {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const weekend = dow === 0 || dow === 6 || HOLIDAYS.has(date);
  if (within(date, SUSPENDED)) return DAYS[weekend ? "suspended-weekend" : "suspended"];
  if (within(date, WINTER)) return DAYS[weekend ? "winter-weekend" : "winter"];
  return DAYS[weekend ? "weekend" : "weekday"];
}
/** 班表頁要列哪幾份：寒假班表結束前都能查 */
export const seasonsOn = (date: string): Season[] => (date <= WINTER.until ? ["term", "winter"] : ["term"]);

/**
 * 現在的臺北時間與日別。班表是臺北時間，所以不看手機的時區（臺灣沒有日光節約時間，固定 +8）。
 * 國定假日（data.ts 的 HOLIDAYS）和星期六、日一樣行駛假日班表。
 */
export function taipeiClock(ms: number): { date: string; mins: number; day: Day } {
  const d = new Date(ms + 8 * 3600_000);
  const date = d.toISOString().slice(0, 10);
  return { date, mins: d.getUTCHours() * 60 + d.getUTCMinutes(), day: dayOn(date) };
}

if (import.meta.env.DEV && taipeiClock(Date.now()).date > HOLIDAYS_UNTIL) console.warn(`data.ts：國定假日只列到 ${HOLIDAYS_UNTIL}，請依新學年的行事曆更新 HOLIDAYS`);

// ── 班表路線 ──

/** 發車後幾分鐘內仍算「這一班」（還來得及看到車） */
export const GRACE_MINS = 3;
/** 平日這個時間起，3 路改排左側 */
export const QUEUE_SWITCH = toMins("17:50");

export const isPast = (t: number, now: number) => t + GRACE_MINS < now;
/** 下一班在第幾個；全部都過了回傳 -1 */
export const nextIndex = (times: string[], now: number) => times.findIndex((t) => !isPast(toMins(t), now));

// ── 1 路（機動發車） ──

export type Period = { a: number; b: number; peak: boolean };

/** 服務時間切成尖峰／離峰時段，依時間排列 */
export function demandPeriods({ hours, peaks = [] }: Pick<Info, "hours" | "peaks">): Period[] {
  const [s, e] = hours.map(toMins);
  const out: Period[] = [];
  let cur = s;
  for (const [a, b] of peaks.map((p) => p.split("–").map(toMins))) {
    if (a > cur) out.push({ a: cur, b: a, peak: false });
    out.push({ a, b, peak: true });
    cur = b;
  }
  if (cur < e) out.push({ a: cur, b: e, peak: false });
  return out;
}

/** 現在是第幾個時段：含開始、不含結束；只有最後一段含結束（17:55 整仍在營運）。不在服務時間回傳 -1 */
export const periodIndex = (list: Period[], now: number) =>
  list.findIndex((p, i) => now >= p.a && (now < p.b || (i === list.length - 1 && now === p.b)));

/** 尖峰或離峰的班距，例如 { mins: 5, text: "約 5 分鐘一班" } */
export function headway(info: Pick<Info, "freq">, peak: boolean): { mins: number; text: string } {
  const text = info.freq?.find(([k]) => k === (peak ? "尖峰時段" : "離峰時段"))?.[1] ?? "機動發車";
  return { mins: Number(/\d+/.exec(text)?.[0] ?? 0), text };
}

const DEMAND = INFO.find((i) => i.freq)!;
const DEMAND_PERIODS = demandPeriods(DEMAND);
/** 1 路現在的班距（不在服務時間時以離峰計） */
export const demandNow = (now: number) => headway(DEMAND, DEMAND_PERIODS[periodIndex(DEMAND_PERIODS, now)]?.peak ?? false);

/** 這條路線首班與末班的時間 */
export function serviceHours(r: Route): [number, number] {
  return r.times ? [toMins(r.times[0]), toMins(r.times[r.times.length - 1])] : [toMins(DEMAND.hours[0]), toMins(DEMAND.hours[1])];
}

// ── 一條路線現在的班表狀態 ──

export type Computed = {
  queue: string;
  /** 班表上今天不會再發車，或 1 路不在服務時間。車可能還在跑最後一趟，要不要抓即時資料看 liveWindow */
  isClosed: boolean;
  /** 1 路：還沒到服務時間 */
  notYet: boolean;
  /** 距下一班幾分鐘；剛發車的 3 分鐘內是負數。1 路沒有班次，固定 0 */
  diff: number;
  bus: string | null;
  later: string[];
  /** 春節停駛 */
  suspended?: boolean;
};

/** 今天行駛的路線 */
export const routesOn = (day: Day) => TIMETABLES[day.season].routes[day.kind];

export function compute(route: Route, day: Day, now: number): Computed {
  // 寒假和假日一樣，2、3 路共用一組班次，都排左側
  const right = day.kind === "weekday" && day.season === "term" && !route.isDemand && !(route.no === "3" && now >= QUEUE_SWITCH);
  const queue = right ? "右側隊伍" : "左側隊伍";
  if (day.suspended) return { queue, isClosed: true, notYet: false, diff: 0, bus: null, later: [], suspended: true };
  if (!route.times) {
    const [s, e] = serviceHours(route);
    return { queue, isClosed: now < s || now > e, notYet: now < s, diff: 0, bus: null, later: [] };
  }
  const i = nextIndex(route.times, now);
  const bus = i < 0 ? null : route.times[i];
  return { queue, isClosed: !bus, notYet: false, diff: bus ? toMins(bus) - now : 0, bus, later: bus ? route.times.slice(i + 1, i + 3) : [] };
}

/** 現在去搭，最久要等幾分鐘；剛開走的班次不算，改看下一班。1 路用目前班距。沒車可等是 Infinity */
export function waitMins(r: Route, c: Computed, now: number): number {
  if (c.isClosed) return Infinity;
  if (r.isDemand) return demandNow(now).mins;
  if (c.diff >= 0) return c.diff;
  return c.later[0] ? toMins(c.later[0]) - now : Infinity;
}

// ── 什麼時候抓即時資料 ──

/** 首班前幾分鐘開始抓 */
export const LIVE_LEAD = 10;
/** 末班發車後再抓幾分鐘，讓最後一趟跑完（實測與評估見 docs/bus-position-logic.md 第 2 節） */
export const LIVE_TAIL = 25;
export function liveWindow(r: Route, now: number): boolean {
  const [first, last] = serviceHours(r);
  return now >= first - LIVE_LEAD && now <= last + LIVE_TAIL;
}

export const timesOf = (id: string) =>
  Object.values(TIMETABLES).flatMap((t) => [...t.routes.weekday, ...t.routes.weekend]).find((r) => r.id === id)?.times ?? [];

// 不該從中間斷開的詞
const WORDS = ["教職員工", "退休人員", "校友", "行政院人事行政總處", "公車動態系統", "欣欣客運", "總務處", "折返站", "無障礙公車", "各班車", "停班", "公告"];
const STOPS = [...new Set(Object.values(BUS_DATA).flat().flatMap((r) => r.stops))].sort((a, b) => b.length - a.length);

/** 時間、時段、站名、「2 路」「5 分鐘」這類詞組不拆行，其餘交給瀏覽器的中文斷行 */
export const TOKEN = new RegExp(
  `(\\d{1,2}:\\d\\d(?:–\\d{1,2}:\\d\\d)?|\\d+\\s?(?:分鐘|路|元|班)|[A-Z]{3}-\\d{4}|${[...STOPS, ...WORDS].join("|")})`,
);
export const tokens = (text: string) => text.split(TOKEN).filter(Boolean);
