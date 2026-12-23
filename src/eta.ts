// 預計到站：起算時間＋站間秒數。邏輯與秒數來源見 docs/eta-logic.md。
//   起算時間：車停在起站（行政大樓）→ 班表發車時間；停在其他站或剛離站 → 那次進站／離站事件的時間；
//             這一段沒有車會經過 → 下一班的班表發車時間（1 路沒有班表，不推算）。
//   收到下一個事件就整組重算，誤差不會一路累積。
import type { Dir, Route } from "./data";
import { tr } from "./i18n";
import type { LiveBus } from "./live";
import { toMins } from "./logic";
import { loopPos } from "./components/bus/vehicles";
import learned from "./segments.json";

/**
 * 站間秒數（「前一站>下一站」，含中途停靠）。2026-12-17 取自政大校車動態系統（nccu.5284.com.tw），
 * Sami 定：三條路線一律用 2 路的數據；3 路「山居學習中心>好漢坡」2 路沒有這段，用 3 路自己量到的值。
 * segments.json 是我們自己的進出站紀錄重算出的平均（scripts/segments.mjs），有樣本的站段以它為準。
 */
export const SEG_BASE: Record<string, number> = {
  "行政大樓>百年樓": 50,
  "百年樓>藝文中心": 14,
  "藝文中心>好漢坡": 43,
  "好漢坡>自強一二三舍": 25,
  "自強一二三舍>山居學習中心": 90,
  "山居學習中心>自強十舍": 86,
  "自強十舍>研創中心": 164,
  "研創中心>六期運動場": 38,
  "六期運動場>研創中心": 94,
  "研創中心>好漢坡": 164,
  "好漢坡>藝文中心": 67,
  "藝文中心>百年樓": 29,
  "百年樓>行政大樓": 52,
  "山居學習中心>好漢坡": 172,
};
/** 自己的紀錄至少要有幾趟，才取代上面的初始值 */
export const MIN_SAMPLES = 5;
const LEARNED = (learned as { segments?: Record<string, { sec: number; n: number }> }).segments ?? {};

export function segSec(from: string, to: string): number {
  const k = `${from}>${to}`;
  const l = LEARNED[k];
  if (l && l.n >= MIN_SAMPLES) return l.sec;
  return SEG_BASE[k] ?? 60;
}

/** 資料時間（臺北時間 "YYYY-MM-DD HH:MM:SS"）→ 當天第幾秒 */
export const secOfDay = (t: string) => {
  const [h, m, s] = t.slice(11, 19).split(":").map(Number);
  return h * 3600 + m * 60 + (s || 0);
};

/** 一條路線兩個方向每一站的預計抵達時間（臺北時間，當天第幾秒）；null＝不顯示。去程第一站是發車資訊，不給 */
export type Etas = Record<Dir, (number | null)[]>;

export function routeEtas(r: Route, buses: LiveBus[] | null, sec: number): Etas {
  const loop = [...r.stops, ...r.down.slice(1)];
  const T = r.stops.length - 1;
  // cum[i]：從起站開到第 i 站要幾秒
  const cum = [0];
  for (let i = 1; i < loop.length; i++) cum.push(cum[i - 1] + segSec(loop[i - 1], loop[i]));
  const best: (number | null)[] = loop.map(() => null);
  // 車不會互相超車：每一站由「它後面最近的那台車」先到，所以從最前面的車開始填，已有的站不再蓋掉
  const put = (q: number, t: number) => {
    if (best[q] === null) best[q] = t;
  };
  // 還沒到的班次（當天第幾秒）
  const deps = (r.times ?? []).map((t) => toMins(t) * 60).filter((t) => t >= sec);
  let claimed = 0;
  const placed = (buses ?? []).flatMap((b) => {
    const pos = loopPos(r, b);
    return pos ? [{ b, ...pos }] : [];
  });
  placed.sort((x, y) => y.p - x.p);
  for (const { b, p, onStop } of placed) {
    let t0: number;
    if (p === 0 && onStop) {
      // 停在起站等發車：從班表發車時間起算；發車時間過了還沒開，就從現在起算
      t0 = Math.max(deps[0] ?? sec, sec);
      claimed = 1;
    } else t0 = b.since ? secOfDay(b.since) : sec;
    for (let q = p + 1; q < loop.length; q++) put(q, t0 + cum[q] - cum[p]);
  }
  // 後面沒有車會經過的站：看下一班（起站已有車在等，那班算它的，再往後一班）
  const next = deps[claimed];
  if (next !== undefined) for (let q = 1; q < loop.length; q++) if (best[q] === null) put(q, next + cum[q]);
  return { up: [null, ...best.slice(1, T + 1)], down: best.slice(T) };
}

/** 膠囊上的字：「3 分後進站」；一小時以上給時刻。最少 1 分，不顯示負數 */
export function etaText(eta: number, sec: number): { big: string; small: string } {
  const mins = Math.max(1, Math.ceil((eta - sec) / 60));
  if (mins < 60) return { big: String(mins), small: tr("分後進站", "min away") };
  const m = Math.floor(eta / 60) % 1440;
  return { big: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, small: tr("進站", "arrives") };
}
