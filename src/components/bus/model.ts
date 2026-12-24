// 一條路線「現在」的狀態：所有畫面共用同一份判斷，只是取不同密度的文字。
//   short：站點路線圖圓牌下的短數字（4'、~5'、–）
//   long：路線列表、班表卡用的一句話（4 分後發車、約 5 分鐘一班、末班已過、今日不行駛）
//   big／small：路線頁第一站旁的大字
// 以前這三處各寫了一套判斷（headLabel、statusTag、departureOf），用字與邊界條件都不一致，現在統一從這裡取。
import { INFO, SUSPENDED, TIMETABLES, type DayKind, type Info, type Route, type Season } from "@/data";
import { dataText, tr } from "@/i18n";
import { demandNow, waitMins, type Computed, type Day } from "@/logic";
import type { TagTone } from "@/components/ui";

export type RouteStatus = {
  short: string;
  long: string;
  big: string;
  small?: string;
  /** 旁白用的完整說法 */
  sr: string;
  tone: TagTone;
  /** 有沒有在營運（尚未營運、末班已過、今日不行駛都是 false） */
  running: boolean;
};

const off = (text: string, big = text): RouteStatus => ({ short: "–", long: text, big, sr: text, tone: "default", running: false });

const ended = () => off(tr("末班已過", "Service ended"), tr("末班已過", "Ended"));

export function routeStatus(r: Route, c: Computed | null, now: number): RouteStatus {
  if (!c) return off(tr("今日不行駛", "No service today"));
  if (c.suspended) return off(tr("春節停駛", "No service (Lunar New Year)"), tr("停駛", "No service"));
  if (r.isDemand) {
    if (c.isClosed) return c.notYet ? off(tr("尚未營運", "Not started yet"), tr("尚未營運", "Not started")) : ended();
    const { mins: n, text } = demandNow(now);
    return { short: `~${n}'`, long: tr(text, `Every ~${n} min`), big: tr(`約 ${n} 分`, `Every ${n}`), small: tr("一班", "min"), sr: tr(`機動發車，${text}`, `runs on demand, ${dataText(text)}`), tone: "frequency", running: true };
  }
  if (c.isClosed || !c.bus) return ended();
  if (c.diff <= 0) return { short: "0'", long: tr("即將發車", "Departing now"), big: tr("即將", "Now"), small: tr("發車", "departing"), sr: tr("即將發車", "departing now"), tone: "eta", running: true };
  if (c.diff < 60)
    return { short: `${c.diff}'`, long: tr(`${c.diff} 分後發車`, `Departs in ${c.diff} min`), big: String(c.diff), small: tr("分後發車", "min to depart"), sr: tr(`${c.diff} 分後發車`, `departs in ${c.diff} min`), tone: "eta", running: true };
  return { short: c.bus, long: tr(`${c.bus} 發車`, `Departs ${c.bus}`), big: c.bus, small: tr("發車", "departs"), sr: tr(`${c.bus} 發車`, `departs at ${c.bus}`), tone: "default", running: true };
}

/** 路線編號（1、2、3），不分平日假日 */
export const ROUTE_NOS = [...new Set(INFO.map((i) => i.no))];

/** 現在去搭等最短的路線；都沒車可等時給第一條 */
export function soonestRoute(computed: { r: Route; c: Computed }[], now: number): string {
  let best = ROUTE_NOS[0];
  let min = Infinity;
  for (const { r, c } of computed) {
    const w = waitMins(r, c, now);
    if (w < min) [best, min] = [r.no, w];
  }
  return best;
}

/** 某路線在某種日子的行駛資料與班表資訊；那天不行駛就是 undefined */
export function routeOn(no: string, kind: DayKind, season: Season = "term"): { r: Route; info: Info } | undefined {
  const t = TIMETABLES[season];
  const r = t.routes[kind].find((x) => x.no === no);
  const info = t.info[kind].find((i) => i.no === no);
  return r && info ? { r, info } : undefined;
}

/** 路線頁要給哪一份班表：今天的；今天不行駛就給同一季另一種日子的，再沒有（寒假 1 路）就給學期平日的 */
export const schedFor = (no: string, { kind, season }: Day) => routeOn(no, kind, season) ?? routeOn(no, kind === "weekend" ? "weekday" : "weekend", season) ?? routeOn(no, "weekday");

const md = (date: string, plus = 0) => {
  const d = new Date(Date.parse(date) + plus * 86400_000);
  return tr(`${d.getUTCMonth() + 1}/${d.getUTCDate()}`, d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }));
};

/** 今天不行駛的說法：tag 用在列表，title 用在路線頁的說明卡 */
export function notRunning({ kind, season, suspended }: Day): { tag: string; title: string; back?: string } {
  if (suspended)
    return {
      tag: tr("春節停駛", "No service"),
      title: tr("春節停駛", "No service during Lunar New Year"),
      back: tr(`${md(SUSPENDED.from)}–${md(SUSPENDED.until)} 停駛，${md(SUSPENDED.until, 1)} 起照學期班表行駛。`, `No buses ${md(SUSPENDED.from)}–${md(SUSPENDED.until)}. The semester timetable resumes on ${md(SUSPENDED.until, 1)}.`),
    };
  if (season === "winter") return { tag: tr("寒假不行駛", "Not in winter break"), title: tr("寒假不行駛", "No service during winter break") };
  if (kind === "weekend") return { tag: tr("假日不行駛", "Weekdays only"), title: tr("假日不行駛", "No service on weekends and holidays") };
  return { tag: tr("平日不行駛", "No weekday service"), title: tr("平日不行駛", "No service on weekdays") };
}

/** 路線網址用編號（#route-2），平日假日同一頁 */
export const routeHref = (no: string) => `#route-${no}`;
