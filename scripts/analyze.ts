// 比較 1、2、3 路在早、中、晚的行車時間。讀 data/events/ 的進出站紀錄，印出 Markdown 表格。
//
//   npm run analyze                         全部紀錄
//   npm run analyze -- 2027-02-22 2027-03-31   只看這段日期（含頭尾）
//
// 只供分析，不影響網站的預計到站（那個仍以 2 路為準，見 collect.ts）。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { HOLIDAYS } from "../src/data.ts";
import { type Ev, loopOf, median, parseCsv, segmentsOf, tripsOf } from "./events.ts";

const DIR = new URL("../data/events/", import.meta.url);

/** 時段依這一趟（或這一段）的出發時間歸類，要換切法改這裡就好，舊紀錄可以重算 */
export const PERIODS = [
  { name: "早", until: "13:00:00" },
  { name: "中", until: "18:40:00" },
  { name: "晚", until: "24:00:00" },
];
const FEW = 10; // 少於這麼多筆就標 ※，中位數還不可靠

export const periodOf = (time: string) => PERIODS.findIndex((p) => time < p.until);
/** 國定假日和星期六、日一樣行駛假日班表 */
export const isHoliday = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) || HOLIDAYS.has(date);

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** 一列：早、中、晚各自的中位數（筆數），最後一欄是最慢與最快時段的差 */
function row(label: string, xs: { at: Ev; sec: number }[]): string {
  const by = PERIODS.map((_, i) => xs.filter((x) => periodOf(x.at.time) === i).map((x) => x.sec));
  const meds = by.filter((b) => b.length).map(median);
  const cells = by.map((b) => (b.length ? `${mmss(median(b))}（${b.length}）${b.length < FEW ? "※" : ""}` : "—"));
  return `| ${label} | ${cells.join(" | ")} | ${meds.length > 1 ? `${Math.max(...meds) - Math.min(...meds)} 秒` : "—"} |`;
}

export function report(evs: Ev[]): string {
  const out: string[] = [];
  const cuts = PERIODS.map((p, i) => `${p.name}（${i ? PERIODS[i - 1].until.slice(0, 5) : "首班"}–${i < PERIODS.length - 1 ? p.until.slice(0, 5) : "末班"}）`);
  const head = (first: string) => [`| ${first} | ${cuts.join(" | ")} | 時段差 |`, `|---${"|---".repeat(PERIODS.length + 1)}|`];
  const days = new Set(evs.map((e) => e.date));
  out.push(`共 ${days.size} 天、${evs.length} 筆進出站紀錄。格內是中位數「分:秒」（筆數），※ 表示不到 ${FEW} 筆、僅供參考。`);
  for (const [title, holiday] of [["平日", false], ["假日", true]] as const) {
    const day = evs.filter((e) => isHoliday(e.date) === holiday);
    if (!day.length) continue;
    const trips = tripsOf(day);
    const segs = segmentsOf(day);
    const nos = ["1", "2", "3"].filter((no) => day.some((e) => e.no === no));
    out.push("", `## ${title}`, "", "### 走一趟", "", ...head("路線"));
    for (const no of nos) {
      const mine = trips.filter((t) => t.no === no);
      const part = (k: "up" | "down") => mine.flatMap((t) => (t[k] === null ? [] : [{ at: t.at, sec: t[k] }]));
      out.push(row(`${no} 路來回`, mine.map((t) => ({ at: t.at, sec: t.total }))), row(`${no} 路去程`, part("up")), row(`${no} 路返程`, part("down")));
    }
    for (const no of nos) {
      const { loop } = loopOf(no);
      out.push("", `### ${no} 路各站間`, "", ...head("站間"));
      for (let i = 1; i < loop.length; i++) {
        const key = `${loop[i - 1]}>${loop[i]}`;
        out.push(row(key.replace(">", " → "), segs.filter((s) => s.no === no && s.key === key)));
      }
    }
  }
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [from = "0000", to = "9999"] = process.argv.slice(2);
  const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".csv")).sort() : [];
  // 各天依日期相接，天內已依時間排序
  const evs = files.map((f) => f.slice(0, 10)).filter((d) => d >= from && d <= to).flatMap((d) => parseCsv(d, readFileSync(new URL(`${d}.csv`, DIR), "utf8")));
  console.log(evs.length ? report(evs) : "這段日期還沒有進出站紀錄。");
}
