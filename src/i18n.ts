// 中英雙語。介面文字在使用的地方用 tr("中文", "English") 並排寫，兩種語言一起改、不會漏；
// data.ts 的班表文字與站名以中文為準（站名同時是資料的 key），英文集中在這裡，顯示時才換。
//
// 語言的順序：網址 ?lang=en／zh → 這次打開時切換的 → 記住的 → 瀏覽器語言（中文以外都給英文）。
// 切換一次只影響這次（重新整理也算這次）；連續兩次打開都切到同一種，才記住，下次直接用它打開。
// 從 ?lang= 連結進來不是使用者自己切的，只影響這次。
// 只有正式頁（main.tsx）會呼叫 initLang；後台、測試頁一律中文。
import { useSyncExternalStore } from "react";
import { readStore, writeStore } from "./lib/storage";

export type Lang = "zh" | "en";
/** localStorage：記住的語言；sessionStorage：這次打開正在用的 */
const KEY = "sbp.lang";
/** localStorage：上次打開時切過去、還沒記住的語言 */
const TRIED = "sbp.langTried";
/** sessionStorage：這次打開之前的狀態，重新整理不會被算成下一次 */
const START = "sbp.langStart";

let lang: Lang = "zh";
const subs = new Set<() => void>();

export const getLang = () => lang;
export const tr = (zh: string, en: string) => (lang === "en" ? en : zh);
/** 並列詞、句子各段之間的標點 */
export const listSep = () => tr("、", ", ");
export const comma = () => tr("，", ", ");

const isLang = (v: string | null): v is Lang => v === "zh" || v === "en";

/** chosen 由前到後，第一個有效的就用；都沒有才看瀏覽器語言 */
export function pickLang(chosen: (string | null)[], preferred: string): Lang {
  return chosen.find(isLang) ?? (/^zh\b/i.test(preferred) ? "zh" : "en");
}

/**
 * 切到 next 之後要記什麼。只看這次打開之前的狀態（home：原本會用哪一種打開；tried：上次切過去的），
 * 所以同一次打開裡來回切幾次都只算最後的結果；切回原本那一種就重新算。
 */
export function remember(home: Lang, tried: string | null, next: Lang): { saved: Lang; tried: Lang | "" } {
  if (next === home) return { saved: home, tried: "" };
  return tried === next ? { saved: next, tried: "" } : { saved: home, tried: next };
}

function apply() {
  document.documentElement.lang = tr("zh-Hant-TW", "en");
  document.title = tr("政大校車在哪裡？", "Where’s the NCCU bus?");
  // 加入主畫面時的預設名稱
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", tr("校車在哪裡", "NCCU Bus"));
}

/** 這次打開之前的狀態（remember 的 home、tried） */
let start: { home: Lang; tried: string | null } = { home: "zh", tried: null };

export function initLang() {
  const param = new URLSearchParams(location.search).get("lang");
  const [home, tried] = readStore("sessionStorage", START)?.split(",") ?? [];
  start = isLang(home ?? null)
    ? { home: home as Lang, tried: tried || null }
    : { home: pickLang([readStore("localStorage", KEY)], navigator.language), tried: readStore("localStorage", TRIED) };
  writeStore("sessionStorage", START, `${start.home},${start.tried ?? ""}`);
  lang = pickLang([param, readStore("sessionStorage", KEY), start.home], navigator.language);
  if (param === lang) writeStore("sessionStorage", KEY, lang);
  apply();
}

export function setLang(next: Lang) {
  lang = next;
  writeStore("sessionStorage", KEY, next);
  const r = remember(start.home, start.tried, next);
  writeStore("localStorage", KEY, r.saved);
  writeStore("localStorage", TRIED, r.tried);
  // 網址上的 ?lang= 已經過時，拿掉；不然重新整理又換回去
  const u = new URL(location.href);
  if (u.searchParams.has("lang")) {
    u.searchParams.delete("lang");
    history.replaceState(history.state, "", u);
  }
  apply();
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
/** App 用它訂閱：換語言時整棵重畫，各元件直接呼叫 tr 即可 */
export const useLang = () => useSyncExternalStore(subscribe, getLang, getLang);

/** 站名英文：總務處英文版校車公告與臺北市公車開放資料的寫法（好漢坡 Haohan Slope、六期運動場 Sixth Stadium） */
export const STOP_EN: Record<string, string> = {
  行政大樓: "Admin. Building",
  百年樓: "BaiNian Building",
  藝文中心: "Art & Culture Center",
  好漢坡: "Haohan Slope",
  自強一二三舍: "ZhiCiang Dorm No.\u00a01–3",
  山居學習中心: "Hillside Learning Lodge",
  自強十舍: "ZhiCiang Dorm No.\u00a010",
  研創中心: "R&I Incubation Center",
  六期運動場: "Sixth Stadium",
};
export const stopName = (zh: string) => (lang === "en" ? (STOP_EN[zh] ?? zh) : zh);

/** data.ts 裡會顯示的文字。改班表時這裡沒跟上，i18n.test.ts 會失敗 */
const DATA_EN: Record<string, string> = {
  上山: "Uphill",
  下山: "Downhill",
  星期一至五上課日: "Mon–Fri on class days",
  "星期六、日及國定假日": "Sat, Sun and national holidays",
  尖峰時段: "Peak",
  離峰時段: "Off-peak",
  "約 5 分鐘一班": "about every 5 min",
  "約 8 分鐘一班": "about every 8 min",
  "08:00–18:00 整點前後 15 分鐘，各班車機動發車。": "From 08:00 to 18:00, buses leave as needed during the 15 minutes before and after each hour.",
  "返程（下山）不經山居學習中心、自強十舍。": "Downhill buses skip Hillside Learning Lodge and ZhiCiang Dorm No. 10.",
  "18:00–19:00 每 8 分鐘一班": "18:00–19:00 every 8 min",
  "19:00–20:00 每 10 分鐘一班": "19:00–20:00 every 10 min",
  "20:00–23:00 每 15 分鐘一班": "20:00–23:00 every 15 min",
  "假日只有 09:00–18:00 的整點班次行駛 2 路。返程（下山）不經山居學習中心、自強十舍。":
    "On weekends and holidays, Route 2 runs only on the hour from 09:00 to 18:00. Downhill buses skip Hillside Learning Lodge and ZhiCiang Dorm No. 10.",
  "09:00–18:00 整點以外的班次，以及 18:00 之後的所有班次。": "All departures not on the hour from 09:00 to 18:00, and every departure after 18:00.",
  "假日 1 路不行駛。2、3 路共用同一組發車班距：09:00–18:00 的整點班次行駛 2 路，其餘班次行駛 3 路。":
    "Route 1 does not run. Routes 2 and 3 share one timetable: departures on the hour from 09:00 to 18:00 are Route 2, and all others are Route 3.",
  寒假星期一至五: "Mon–Fri during winter break",
  "寒假星期六、日及國定假日": "Sat, Sun and national holidays during winter break",
  "不經自強十舍，請到山居學習中心站候車。": "Does not stop at ZhiCiang Dorm No. 10; please wait at Hillside Learning Lodge.",
  "12/28–2/3 行駛，2/4–2/12 春節停駛，2/13 起照學期班表。寒假 1 路不行駛。":
    "Runs Dec 28–Feb 3. No service Feb 4–12 for Lunar New Year; the semester timetable resumes Feb 13. Route 1 does not run.",
  "12/28–2/3 行駛，2/4–2/12 春節停駛，2/13 起照學期班表。寒假 1 路不行駛。19:00 的班次平日是 2 路，假日是 3 路。":
    "Runs Dec 28–Feb 3. No service Feb 4–12 for Lunar New Year; the semester timetable resumes Feb 13. Route 1 does not run. The 19:00 bus is Route 2 on weekdays and Route 3 on weekends and holidays.",
};
export const dataText = (zh: string) => (lang === "en" ? (DATA_EN[zh] ?? zh) : zh);
export const hasDataText = (zh: string) => zh in DATA_EN;

/** 排哪一邊（logic.ts 的 queue：左側隊伍／右側隊伍） */
export const queueText = (q: string) => tr(`排${q}`, q.startsWith("左") ? "Left queue" : "Right queue");
export const busCount = (n: number) => tr(`${n} 台`, `${n} ${n === 1 ? "bus" : "buses"}`);
