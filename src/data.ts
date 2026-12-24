// 班表與乘車資訊：資料來源為總務處事務組公告（115 學年度第一學期）

/** 平日／假日 */
export type DayKind = "weekday" | "weekend";
/** 用哪一份班表：學期中、寒假 */
export type Season = "term" | "winter";

/** 去程（上山）／返程（下山） */
export type Dir = "up" | "down";

export type Route = {
  id: string;
  no: string;
  name: string;
  dest: string;
  /** 上山的行駛順序，取自下方 PATH_*，不另外維護 */
  stops: string[];
  /** 下山的行駛順序，即時動態排序用 */
  down: string[];
  turn: string;
  times?: string[];
  isDemand?: boolean;
};

// 行駛路線只在這裡寫一次；「即時班次」的停靠站與「班次資訊」的路線都從這裡取
type Path = [string, string[]][];
const PATH_1: Path = [
  ["上山", ["行政大樓", "百年樓", "藝文中心", "好漢坡"]],
  ["下山", ["好漢坡", "藝文中心", "百年樓", "行政大樓"]],
];
const PATH_2: Path = [
  ["上山", ["行政大樓", "百年樓", "藝文中心", "好漢坡", "自強一二三舍", "山居學習中心", "自強十舍", "研創中心", "六期運動場"]],
  ["下山", ["六期運動場", "研創中心", "好漢坡", "藝文中心", "百年樓", "行政大樓"]],
];
const PATH_3: Path = [
  ["上山", ["行政大樓", "百年樓", "藝文中心", "好漢坡", "自強一二三舍", "山居學習中心"]],
  ["下山", ["山居學習中心", "好漢坡", "藝文中心", "百年樓", "行政大樓"]],
];
const up = (p: Path) => p[0][1];
const dn = (p: Path) => p[1][1];
const RETURN_2 = "返程（下山）不經山居學習中心、自強十舍。";

export const BUS_DATA: Record<DayKind, Route[]> = {
  weekday: [
    { id: "1", no: "1", name: "政大 1 路", dest: "往 好漢坡", stops: up(PATH_1), down: dn(PATH_1), turn: "好漢坡", isDemand: true },
    {
      id: "2", no: "2", name: "政大 2 路", dest: "往 六期運動場",
      stops: up(PATH_2), down: dn(PATH_2), turn: "六期運動場",
      times: ["07:30", "07:50", "08:20", "08:40", "09:20", "09:50", "10:20", "10:50", "11:20", "11:50", "12:20", "13:20", "13:50", "14:20", "14:50", "15:20", "15:50", "16:20", "16:50", "17:20", "17:50", "18:10", "19:10", "20:10", "21:30"],
    },
    {
      id: "3", no: "3", name: "政大 3 路", dest: "往 山居學習中心",
      stops: up(PATH_3), down: dn(PATH_3), turn: "山居學習中心",
      times: ["08:10", "09:30", "10:10", "10:30", "11:10", "11:30", "12:10", "13:10", "13:30", "14:10", "14:30", "15:10", "15:30", "16:30", "17:10", "17:30", "18:00", "18:08", "18:16", "18:24", "18:32", "18:40", "18:48", "18:56", "19:00", "19:10", "19:20", "19:30", "19:40", "19:50", "20:00", "20:15", "20:30", "20:45", "21:00", "21:15", "21:30", "21:45", "22:00", "22:15", "22:30", "22:45", "23:00"],
    },
  ],
  // 假日兩線共用發車班距：整點班次行駛 2 路，其餘行駛 3 路
  weekend: [
    {
      id: "2-WK", no: "2", name: "政大 2 路", dest: "往 六期運動場",
      stops: up(PATH_2), down: dn(PATH_2), turn: "六期運動場",
      times: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"],
    },
    {
      id: "3-WK", no: "3", name: "政大 3 路", dest: "往 山居學習中心",
      stops: up(PATH_3), down: dn(PATH_3), turn: "山居學習中心",
      times: ["09:20", "09:40", "10:20", "10:40", "11:20", "12:20", "12:40", "13:20", "13:40", "14:20", "14:40", "15:20", "15:40", "16:20", "16:40", "17:20", "18:20", "18:40", "19:00", "19:20", "19:40", "20:00", "20:20", "20:40", "21:00", "21:20", "21:40", "22:00", "22:15", "22:30", "22:45", "23:00"],
    },
  ],
};

export type Info = {
  id: string;
  no: string;
  name: string;
  days: string;
  hours: [string, string];
  ends: [string, string];
  path: Path;
  turn: string;
  timesFrom?: string;
  freq?: [string, string][];
  peaks?: string[];
  freqNote?: string[];
  note?: string;
};

export const WEEKDAYS = "星期一至五上課日";
export const HOLI = "星期六、日及國定假日";

/**
 * 落在星期一到五的國定假日與補假，這些日子行駛假日班表。
 * 來源：國立政治大學 115 學年度行事曆（115 年 7 月版）https://aca.nccu.edu.tw/download/calendar115_ch_new.pdf
 * 校慶、校際活動週是「停課」不是國定假日，不列；寒假與春節停駛見下方 WINTER、SUSPENDED。
 * 每學年要更新，HOLIDAYS_UNTIL 之後只能判斷星期六、日（開發模式會在 console 提醒）。
 */
export const HOLIDAYS_UNTIL = "2027-07-31";
export const HOLIDAYS = new Set([
  "2026-09-25", // 中秋節
  "2026-09-28", // 教師節
  "2026-10-09", // 國慶日補假
  "2026-10-26", // 臺灣光復暨金門古寧頭大捷紀念日補假
  "2026-12-25", // 行憲紀念日
  "2027-01-01", // 開國紀念日
  "2027-02-04", "2027-02-05", "2027-02-08", "2027-02-09", "2027-02-10", // 小年夜、除夕、春節與補假
  "2027-03-01", // 和平紀念日補假
  "2027-04-05", "2027-04-06", // 民族掃墓節、兒童節補假
  "2027-04-30", // 勞動節補假
  "2027-06-09", // 端午節
]);

export const INFO: Info[] = [
  {
    id: "1", no: "1", name: "政大 1 路", days: WEEKDAYS, hours: ["07:30", "17:55"], ends: ["行政大樓", "好漢坡"],
    path: PATH_1,
    turn: "好漢坡",
    freq: [["尖峰時段", "約 5 分鐘一班"], ["離峰時段", "約 8 分鐘一班"]],
    peaks: ["07:45–08:15", "08:45–09:15", "09:45–10:15", "10:45–11:15", "11:45–12:15", "12:45–13:15", "13:45–14:15", "14:45–15:15", "15:45–16:15", "16:45–17:15"],
    note: "08:00–18:00 整點前後 15 分鐘，各班車機動發車。",
  },
  {
    id: "2", no: "2", name: "政大 2 路", days: WEEKDAYS, hours: ["07:30", "21:30"], ends: ["行政大樓", "六期運動場"],
    path: PATH_2, turn: "六期運動場", timesFrom: "2",
    note: RETURN_2,
  },
  {
    id: "3", no: "3", name: "政大 3 路", days: WEEKDAYS, hours: ["08:10", "23:00"], ends: ["行政大樓", "山居學習中心"],
    path: PATH_3, turn: "山居學習中心", timesFrom: "3",
    freqNote: ["18:00–19:00 每 8 分鐘一班", "19:00–20:00 每 10 分鐘一班", "20:00–23:00 每 15 分鐘一班"],
  },
];

export const INFO_WK: Info[] = [
  {
    id: "w2", no: "2", name: "政大 2 路", days: HOLI, hours: ["09:00", "18:00"], ends: ["行政大樓", "六期運動場"],
    path: PATH_2, turn: "六期運動場", timesFrom: "2-WK",
    note: `假日只有 09:00–18:00 的整點班次行駛 2 路。${RETURN_2}`,
  },
  {
    id: "w3", no: "3", name: "政大 3 路", days: HOLI, hours: ["09:20", "23:00"], ends: ["行政大樓", "山居學習中心"],
    path: PATH_3, turn: "山居學習中心", timesFrom: "3-WK",
    note: "09:00–18:00 整點以外的班次，以及 18:00 之後的所有班次。",
  },
];

export const MODE_NOTE = {
  weekday: "",
  weekend: "假日 1 路不行駛。2、3 路共用同一組發車班距：09:00–18:00 的整點班次行駛 2 路，其餘班次行駛 3 路。",
};

// ── 寒假 ──
// 來源：總務處事務組 2026-12-18【115學年度寒假校內公車公告】（WINTER_SOURCE_URL）。
// 公告把結束日寫成 116/12/12、恢復日寫成 115/2/13；依括號裡的星期核對，是 2027-02-12（五）與 2027-02-13（六）。
// 星期一到日同一組時刻，黃底是 2 路、其餘是 3 路，1 路不行駛。
// 星期六、日與國定假日只有 08:00–18:00 整點的黃底班次行駛 2 路（公告備註 2），其餘黃底班次改行駛 3 路。

/** 寒假班表實際行駛的日期（含頭尾） */
export const WINTER = { from: "2026-12-28", until: "2027-02-03" };
/** 春節停駛（含頭尾），隔天起照學期班表 */
export const SUSPENDED = { from: "2027-02-04", until: "2027-02-12" };

const WINTER_ALL = ["08:00", "08:20", "08:40", "09:00", "09:20", "09:40", "10:00", "10:20", "10:40", "11:00", "11:20", "11:40", "12:00", "12:20", "13:00", "13:20", "13:40", "14:00", "14:20", "14:40", "15:00", "15:20", "15:40", "16:00", "16:20", "16:40", "17:00", "17:20", "17:40", "18:00", "18:20", "19:00", "19:20", "19:40", "20:00", "20:20", "20:40", "21:00", "21:20", "21:40", "22:00", "22:15", "22:30", "23:00"];
/** 公告表格裡黃底的班次 */
const WINTER_YELLOW = ["08:00", "08:20", "08:40", "09:00", "10:00", "11:00", "12:00", "13:00", "13:20", "14:00", "15:00", "16:00", "17:00", "17:20", "17:40", "18:00", "19:00"];
const WINTER_YELLOW_WK = WINTER_YELLOW.filter((t) => t.endsWith(":00") && t <= "18:00");

const winterRoutes = (id: string, two: string[]): Route[] => [
  { id: `2-${id}`, no: "2", name: "政大 2 路", dest: "往 六期運動場", stops: up(PATH_2), down: dn(PATH_2), turn: "六期運動場", times: two },
  { id: `3-${id}`, no: "3", name: "政大 3 路", dest: "往 山居學習中心", stops: up(PATH_3), down: dn(PATH_3), turn: "山居學習中心", times: WINTER_ALL.filter((t) => !two.includes(t)) },
];
const WINTER_ROUTES: Record<DayKind, Route[]> = { weekday: winterRoutes("W", WINTER_YELLOW), weekend: winterRoutes("WWK", WINTER_YELLOW_WK) };

const NOTE_3_WINTER = "不經自強十舍，請到山居學習中心站候車。";
const winterInfo = (id: string, days: string, hours2: [string, string], hours3: [string, string], note2: string): Info[] => [
  { id: `w2-${id}`, no: "2", name: "政大 2 路", days, hours: hours2, ends: ["行政大樓", "六期運動場"], path: PATH_2, turn: "六期運動場", timesFrom: `2-${id}`, note: note2 },
  { id: `w3-${id}`, no: "3", name: "政大 3 路", days, hours: hours3, ends: ["行政大樓", "山居學習中心"], path: PATH_3, turn: "山居學習中心", timesFrom: `3-${id}`, note: NOTE_3_WINTER },
];
const WINTER_WEEKDAYS = "寒假星期一至五";
const WINTER_HOLI = "寒假星期六、日及國定假日";
const WINTER_DATES = "12/28–2/3 行駛，2/4–2/12 春節停駛，2/13 起照學期班表。寒假 1 路不行駛。";

/** 一份班表：路線、班表卡、行駛日與說明 */
export type Timetable = { routes: Record<DayKind, Route[]>; info: Record<DayKind, Info[]>; days: Record<DayKind, string>; note: Record<DayKind, string> };
export const TIMETABLES: Record<Season, Timetable> = {
  term: { routes: BUS_DATA, info: { weekday: INFO, weekend: INFO_WK }, days: { weekday: WEEKDAYS, weekend: HOLI }, note: MODE_NOTE },
  winter: {
    routes: WINTER_ROUTES,
    info: {
      weekday: winterInfo("W", WINTER_WEEKDAYS, ["08:00", "19:00"], ["09:20", "23:00"], RETURN_2),
      weekend: winterInfo("WWK", WINTER_HOLI, ["08:00", "18:00"], ["08:20", "23:00"], `假日只有 08:00–18:00 的整點班次行駛 2 路。${RETURN_2}`),
    },
    days: { weekday: WINTER_WEEKDAYS, weekend: WINTER_HOLI },
    note: { weekday: WINTER_DATES, weekend: `${WINTER_DATES}08:00–18:00 的整點班次行駛 2 路，其餘班次行駛 3 路。` },
  },
};

/** 班表公告的學期；換班表時和 SOURCE_URL 一起改 */
export const SEMESTER = "115-1";
/**
 * 即時位置的來源標示。政府資料開放授權條款第三條第二項要求照附件的格式標示：提供機關、年份、資料名稱、條款聲明與網址，
 * 沒有標示視為未取得授權。資料名稱照臺北市「Data.Taipei 平台 API 說明文件」。
 */
export const OPEN_DATA_LICENSE = "https://data.gov.tw/license";
export const openDataCredit = (year: number, en: boolean) =>
  en
    ? `Taipei City Public Transportation Office, ${year}, Taipei City bus open data: GetBusData and GetBusEvent. The Open Data is made available to the public under the Open Government Data License, User can make use of it when complying to the condition and obligation of its terms.`
    : `臺北市公共運輸處 ${year} 年臺北市公車動態資訊：定時車機資訊（GetBusData）、定點車機資訊（GetBusEvent）。此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。`;

export const SOURCE_URL =
  "https://nccuga.nccu.edu.tw/zh/%E8%A8%8A%E6%81%AF%E5%85%AC%E5%91%8A_/%E4%BA%8B%E5%8B%99%E7%B5%84/5872-123";
export const WINTER_SOURCE_URL =
  "https://nccuga.nccu.edu.tw/zh/%E8%A8%8A%E6%81%AF%E5%85%AC%E5%91%8A_/%E4%BA%8B%E5%8B%99%E7%B5%84/6869-%E3%80%90115%E5%AD%B8%E5%B9%B4%E5%BA%A6%E5%AF%92%E5%81%87%E6%A0%A1%E5%85%A7%E5%85%AC%E8%BB%8A%E5%85%AC%E5%91%8A%E3%80%91";
