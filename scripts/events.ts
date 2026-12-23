// 進出站紀錄的共用部分：路線位置、紀錄檔格式、從紀錄算出「站間」與「整趟」秒數。
// collect.ts（蒐集）與 analyze.ts（分析）共用。
import { BUS_DATA, type Dir } from "../src/data.ts";

/** 一次進站（on）或離站。time 是臺北時間 "HH:MM:SS" */
export type Ev = { date: string; time: string; no: string; dir: Dir; stop: string; on: boolean; bus: string };

const MIN_SEC = 5; // 站間比這更短或更長的當作資料錯誤
const MAX_SEC = 900;
const MAX_TRIP = 3600; // 一趟超過 1 小時當作中途離開過路線

/** 一圈的站序：去程接返程，折返站只算一次；T 是折返站的位置 */
export const loopOf = (no: string) => {
  const r = BUS_DATA.weekday.find((x) => x.no === no)!;
  return { loop: [...r.stops, ...r.down.slice(1)], T: r.stops.length - 1, r };
};

/** 車在一圈上的第幾站（折返站算去程那一格）；站名不在這條路線上是 -1 */
export function posOf({ no, dir, stop }: Pick<Ev, "no" | "dir" | "stop">): number {
  const { r, T } = loopOf(no);
  const i = (dir === "up" ? r.stops : r.down).indexOf(stop);
  return i < 0 ? -1 : dir === "up" ? i : T + i;
}

const secOf = (e: Ev) => Date.parse(`${e.date}T${e.time}+08:00`) / 1000;

/** at：這一段或這一趟開始的那筆事件，用來判斷日期與時段 */
export type SegSample = { no: string; key: string; at: Ev; sec: number };
export type Trip = { no: string; at: Ev; total: number; up: number | null; down: number | null };

/**
 * 站間秒數：同一台車「抵達 A」之後接著「抵達下一站 B」，含在 A 的停靠時間。
 * 起站（行政大樓）車會停很久等發車，改用「離開起站」起算，和 eta.ts 從班表發車時間起算一致。
 * 漏抓任何一個進站事件的那一段就不算，不會用猜的補。紀錄須依時間先後排列。
 */
export function segmentsOf(evs: Ev[]): SegSample[] {
  const mark = new Map<string, { no: string; p: number; e: Ev }>(); // 車 → 起算點
  const out: SegSample[] = [];
  for (const e of evs) {
    const p = posOf(e);
    if (p < 0) continue;
    const m = mark.get(e.bus);
    if (!e.on) {
      if (p === 0) mark.set(e.bus, { no: e.no, p, e });
      continue;
    }
    if (m && m.no === e.no && p === m.p + 1) {
      const sec = secOf(e) - secOf(m.e);
      const { loop } = loopOf(e.no);
      if (sec >= MIN_SEC && sec <= MAX_SEC) out.push({ no: e.no, key: `${loop[m.p]}>${loop[p]}`, at: m.e, sec });
    }
    if (p === 0) mark.delete(e.bus); // 起站要等離站才起算
    // 1 路折返站去、返程各有一個站牌：接連兩筆進站是同一次停靠，從第一筆起算
    else if (!(m && m.no === e.no && m.p === p && m.e.dir !== e.dir)) mark.set(e.bus, { no: e.no, p, e });
  }
  return out;
}

/**
 * 整趟來回：同一台車離開行政大樓，到返程抵達行政大樓。中間漏抓幾站沒關係，只要頭尾都有。
 * 去程算到抵達折返站，返程從那一刻算起（含在折返站的停留）；漏抓折返站時兩者是 null。
 */
export function tripsOf(evs: Ev[]): Trip[] {
  const open = new Map<string, { at: Ev; p: number; turn: number | null }>();
  const out: Trip[] = [];
  for (const e of evs) {
    const p = posOf(e);
    if (p < 0) continue;
    if (p === 0) {
      if (e.on) open.delete(e.bus);
      else open.set(e.bus, { at: e, p, turn: null });
      continue;
    }
    const o = open.get(e.bus);
    if (!o) continue;
    if (o.at.no !== e.no || p < o.p || secOf(e) - secOf(o.at) > MAX_TRIP) {
      open.delete(e.bus); // 換路線、倒退或太久：這一趟不完整
      continue;
    }
    o.p = p;
    const { loop, T } = loopOf(e.no);
    const t = secOf(e) - secOf(o.at);
    if (p === T && e.on) o.turn ??= t;
    if (p === loop.length - 1 && e.on) {
      out.push({ no: e.no, at: o.at, total: t, up: o.turn, down: o.turn === null ? null : t - o.turn });
      open.delete(e.bus);
    }
  }
  return out;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
}

// 紀錄檔：data/events/YYYY-MM-DD.csv，一天一檔
const HEAD = "時間,路線,方向,站名,進離站,車號";

export function parseCsv(date: string, text: string): Ev[] {
  return text.split("\n").slice(1).filter(Boolean).map((l) => {
    const [time, no, dir, stop, on, bus] = l.split(",");
    return { date, time, no, dir: dir === "去程" ? "up" : "down", stop, on: on === "進站", bus };
  });
}

/** 新紀錄併進當天原有的檔案：去掉重複、依時間排序（交班時前後兩次蒐集會讀到同一筆） */
export function mergeCsv(old: string, add: Ev[]): string {
  const rows = add.map((e) => [e.time, e.no, e.dir === "up" ? "去程" : "返程", e.stop, e.on ? "進站" : "離站", e.bus].join(","));
  // 只比時間：同一秒的紀錄維持原本先後
  const all = [...new Set([...old.split("\n").slice(1).filter(Boolean), ...rows])].sort((a, b) => (a.slice(0, 8) < b.slice(0, 8) ? -1 : a.slice(0, 8) > b.slice(0, 8) ? 1 : 0));
  return [HEAD, ...all].join("\n") + "\n";
}
