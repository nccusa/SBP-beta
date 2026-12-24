// 一條路線「現在」的狀態：所有畫面共用同一份判斷，只是取不同密度的文字。
//   short：站點路線圖圓牌下的短數字（4'、~5'、–）
//   long：路線列表、班表卡用的一句話（4 分後發車、約 5 分鐘一班、末班已過、今日不行駛）
//   big／small：路線頁第一站旁的大字
// 以前這三處各寫了一套判斷（headLabel、statusTag、departureOf），用字與邊界條件都不一致，現在統一從這裡取。
import { BUS_DATA, INFO, INFO_WK, type Info, type Route } from "@/data";
import { dataText, tr } from "@/i18n";
import { demandNow, waitMins, type Computed } from "@/logic";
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
export function routeOn(no: string, weekend: boolean): { r: Route; info: Info } | undefined {
  const r = BUS_DATA[weekend ? "weekend" : "weekday"].find((x) => x.no === no);
  const info = (weekend ? INFO_WK : INFO).find((i) => i.no === no);
  return r && info ? { r, info } : undefined;
}

/** 路線網址用編號（#route-2），平日假日同一頁 */
export const routeHref = (no: string) => `#route-${no}`;
