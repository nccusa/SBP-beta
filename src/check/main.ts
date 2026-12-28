// 動畫檢查頁（motion-check.html，只在開發時用；scripts/motion-check.ts 會自動跑）。
// 正式頁的 App 原封不動，用固定步進的時鐘（ticker.ts）與假資料（preview/world.ts）演出一連串操作，逐格量畫面。
// 任何操作、在任何時間點被另一個操作打斷，都要守住 rules.ts 的規則。
import { clock, hold, speed, watch } from "./ticker";
import { nextFrame, resetWorld, servedCount, setBuses, setDown, setPlace, type Bus } from "@/preview/world";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import "@/styles.css";
import "@/preview/phone.css";
import App from "@/App";
import { getLang, setLang } from "@/i18n";
import { START, TAPS, cases, wild, type Case, type Start, type StartState, type Tap } from "./cases";
import { inspect, look, residue, type Problem, type Shot } from "./rules";

/** 對照組：同樣的操作，但系統開了「減少動態效果」，每一步都直接到位 */
let still = false;
const media = window.matchMedia.bind(window);
window.matchMedia = (q) => (q.includes("prefers-reduced-motion") ? ({ matches: still, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : media(q));

const wait = async (ms: number) => {
  for (const end = clock() + ms; clock() < end; ) await nextFrame();
};
const visible = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length);

/** 字型都到了沒 */
let warm = false;
let root: Root | undefined;
async function open(name: Start) {
  const s: StartState = START[name];
  speed(s.early ? 1 : 6);
  root?.unmount();
  if (getLang() !== "zh") setLang("zh");
  resetWorld(s);
  scrollTo(0, 0);
  const n = servedCount();
  root = createRoot(document.getElementById("root")!);
  flushSync(() => root!.render(createElement(App)));
  for (let i = 0; i < 200 && servedCount() < n + 2; i++) await nextFrame();
  await document.fonts.ready;
  // 第一次打開要等字型，等多久看電腦快慢，倒數就會落在不同的時刻；字型到了再從頭打開一次
  if (!warm) {
    warm = true;
    return open(name);
  }
  if (s.guide) visible("button").find((b) => b.textContent === "重新看使用說明")!.click();
  if (!s.early) await wait(650);
  if (s.via) {
    tap(s.via);
    await wait(1350);
  }
  if (s.scroll) visible(s.scroll)[0].scrollIntoView({ block: "center" });
  if (!s.early) await wait(200);
  speed(1);
  opened = clock();
}
/** 打開之後過了多久。兩邊都在同一刻比，倒數的數字才會一樣 */
let opened = 0;
const LONG = 4600;
/** 比之前這麼久對一次時：夠數字滾完，又短到中間幾乎不會再跨過一分鐘 */
const SYNC = 400;
async function settle() {
  speed(6);
  await wait(opened + LONG - SYNC - clock());
  // 路線頁的倒數每 5 秒對一次時，從那一頁打開時算起，所以兩邊可能差幾秒，剛好跨過一分鐘就不一樣。
  // 哪裡會跨過要看站間秒數，那份資料每天自動更新。比之前讓兩邊都對一次時（和切回分頁時一樣）
  if (location.hash.startsWith("#route")) document.dispatchEvent(new Event("visibilitychange"));
  await wait(SYNC);
  speed(1);
}

/** 手指點得到才算數：被蓋住、不能按（inert）、在畫面外的，真人也按不到 */
function tap(t: Tap): boolean {
  const how = TAPS[t];
  if ("none" in how) return true;
  if ("buses" in how) {
    setBuses(how.buses as Bus[]);
    return true;
  }
  if ("online" in how) {
    setDown(false);
    return true;
  }
  if ("place" in how) {
    setPlace(how.place);
    document.dispatchEvent(new Event("visibilitychange"));
    return true;
  }
  if ("wheel" in how) {
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 40 }));
    return true;
  }
  if ("swipe" in how) {
    if (!history.state?.at) return false;
    dispatchEvent(Object.defineProperty(new PopStateEvent("popstate"), "hasUAVisualTransition", { value: true }));
    history.back();
    return true;
  }
  for (const el of visible(how.tap)) {
    const r = el.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const at = document.elementFromPoint(x, y);
    if (!at || !el.contains(at)) continue;
    const o = { bubbles: true, clientX: x, clientY: y };
    at.dispatchEvent(new PointerEvent("pointerdown", o));
    at.dispatchEvent(new PointerEvent("pointerup", o));
    (at as HTMLElement).click();
    return true;
  }
  return false;
}

/** 依序演完，回傳每一步有沒有按到 */
async function perform(c: Case): Promise<boolean[]> {
  const hit: boolean[] = [];
  for (const [t, after] of c.steps) {
    hit.push(tap(t));
    await wait(after);
  }
  await wait(1350);
  return hit;
}

export type Result = { name: string; problems: Problem[]; hit: boolean[] };

/** 對照組：只做有按到的，每一步都等它做完 */
const done = new Map<string, Shot>();
async function ideal(start: Start, taps: [Tap, number][], rate: number): Promise<Shot> {
  const key = [start, ...taps].join();
  const known = done.get(key);
  if (known) return known;
  still = true;
  await open(start);
  speed(rate);
  for (const [t, after] of taps) {
    tap(t);
    await wait(after);
  }
  await settle();
  const s = look(0);
  still = false;
  done.set(key, s);
  return s;
}

const WIDTH = innerWidth;
async function run(c: Case): Promise<Result> {
  still = false;
  await open(c.start);
  const shots: Shot[] = [];
  const stop = watch((t) => void shots.push(look(t)));
  const hit = await perform(c);
  stop();
  // 本來就不演、一格換好的：側滑返回（系統自己在演）；抓不到位置的提示（Sami 2026-12-22 決定不做過渡）
  const instant = c.start === "failing" || c.steps.some(([t]) => t === "swipe" || t === "online");
  const problems = inspect(shots, WIDTH).filter((p) => !instant || p.rule === "版面");
  await settle();
  problems.push(...residue());
  const end = look(0);
  const taps = c.steps.filter((_, i) => hit[i]);
  let bad = compare(end, await ideal(c.start, taps.map(([t]) => [t, 650]), 6));
  // 倒數的分鐘看的是那一頁打開的時刻：不一樣時，改用同樣的時刻按一次再比
  if (bad.length) bad = compare(end, await ideal(c.start, taps, 1));
  problems.push(...bad);
  return { name: c.name, problems, hit };
}

function compare(end: Shot, want: Shot): Problem[] {
  const problems: Problem[] = [];
  for (const [k, w] of want.items) {
    const e = end.items.get(k);
    if (!w.seen && !e?.seen) continue;
    if (!e) problems.push({ rule: "結果", at: 0, what: `少了 ${w.name}` });
    else if (Math.abs(e.x - w.x) > 1 || Math.abs(e.y - w.y) > 1 || Math.abs(e.o - w.o) > 0.02) problems.push({ rule: "結果", at: 0, what: `${w.name} 應該在 ${w.x},${w.y}（${w.o}），卻在 ${e.x},${e.y}（${e.o}）` });
  }
  for (const [k, e] of end.items) if (e.seen && !want.items.has(k)) problems.push({ rule: "結果", at: 0, what: `多了 ${e.name}` });
  if (Math.abs(end.scrollY - want.scrollY) > 1) problems.push({ rule: "結果", at: 0, what: `捲動位置應該是 ${want.scrollY}，卻是 ${end.scrollY}` });
  return problems;
}

/** 逐格紀錄，除錯用 */
async function trace(c: Case) {
  await open(c.start);
  const shots: Shot[] = [];
  const stop = watch((t) => void shots.push(look(t)));
  await perform(c);
  stop();
  return shots.map((s) => ({ ...s, items: [...s.items.values()].filter((i) => i.seen) }));
}

/** 全部的案例，加上 n 串亂按 */
const every = (n: number) => [...cases(), ...Array.from({ length: n }, (_, i) => wild(i + 1))];

declare global {
  interface Window {
    check: { all: typeof every; run: typeof run; trace: typeof trace; open: typeof open; tap: typeof tap; wait: typeof wait; hold: typeof hold };
  }
}
window.check = { all: every, run, trace, open, tap, wait, hold };
