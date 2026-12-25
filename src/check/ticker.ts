// 動畫檢查用的時鐘：一定要最先載入。
// 瀏覽器每畫一格，頁面裡的時間就固定前進 1/60 秒，和電腦快慢無關：同一個案例每次跑出來的每一格都一樣，
// CI 的機器很慢也不會誤報。動畫（WAAPI、CSS）、計時器、requestAnimationFrame、時刻全部跟著這個時鐘走。
export const FRAME = 1000 / 60;

const raf = window.requestAnimationFrame.bind(window);
const RealDate = Date;
const EPOCH = RealDate.now();
let now = 0;

performance.now = () => now;
window.Date = class extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(EPOCH + now);
  }
  static now() {
    return EPOCH + now;
  }
} as DateConstructor;

type Job = { id: number; at: number; every?: number; run: () => void };
let jobs: Job[] = [];
let id = 1;
const add = (f: TimerHandler, ms: number, a: unknown[], every?: number) => {
  jobs.push({ id: ++id, at: now + Math.max(0, ms || 0), every, run: () => (f as (...x: unknown[]) => void)(...a) });
  return id;
};
const drop = (n?: number) => void (jobs = jobs.filter((j) => j.id !== n));
window.setTimeout = ((f: TimerHandler, ms = 0, ...a: unknown[]) => add(f, ms, a)) as typeof window.setTimeout;
window.setInterval = ((f: TimerHandler, ms = 0, ...a: unknown[]) => add(f, ms, a, Math.max(1, ms))) as typeof window.setInterval;
window.clearTimeout = window.clearInterval = drop as typeof window.clearTimeout;

let frames: { id: number; f: FrameRequestCallback }[] = [];
window.requestAnimationFrame = (f) => {
  frames.push({ id: ++id, f });
  return id;
};
window.cancelAnimationFrame = (n) => void (frames = frames.filter((x) => x.id !== n));

/** 由這裡推進的動畫：瀏覽器自己的時間軸停住，每一格給它新的 currentTime */
const held = new WeakSet<Animation>();
/** 倒著走的。playbackRate 要到瀏覽器的下一格才會變成負的，這裡自己記 */
const back = new WeakSet<Animation>();
const reverse = Animation.prototype.reverse;
Animation.prototype.reverse = function () {
  if (!back.delete(this)) back.add(this);
  reverse.call(this);
  this.pause();
};
// 一建立就停住，等下一次 drive 才走：真的時間走了多少都不算
const animate = Element.prototype.animate;
Element.prototype.animate = function (...a) {
  const x = animate.apply(this, a);
  x.pause();
  return x;
};
function drive() {
  for (const a of document.getAnimations()) {
    if (a.playState === "finished") continue;
    // CSS 的動畫、過渡沒有統一的入口，第一次看到時從頭開始
    let t = held.has(a) || a.playState === "paused" ? Number(a.currentTime ?? 0) : 0;
    held.add(a);
    t += back.has(a) ? -FRAME : FRAME;
    const end = Number(a.effect?.getComputedTiming().endTime ?? 0);
    if (back.has(a) ? t <= 0.01 : t >= end - 0.01 && Number.isFinite(end)) a.finish();
    else {
      a.pause();
      a.currentTime = t;
    }
  }
}

/** 每一格：畫面都更新完之後呼叫 */
const watchers = new Set<(t: number) => void>();
export const watch = (f: (t: number) => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
export const clock = () => now;
/** 定格：時間停住，畫面留在這一格（截圖用） */
let still = false;
export const hold = (on: boolean) => void (still = on);

/** 沒有在量的時候（擺起始畫面、演完之後等資料）快轉：瀏覽器的一格走好幾格 */
let steps = 1;
export const speed = (n: number) => void (steps = n);

// 瀏覽器的一格：先送出上一步的 finish 事件（瀏覽器自己做），再跑頁面的影格、量畫面，最後把時間推到下一格
raf(function tick() {
  if (!still) for (let n = 0; n < steps; n++) step();
  raf(tick);
});
function step() {
  const batch = frames;
  frames = [];
  for (const { f } of batch) f(now);
  for (const w of watchers) w(now);
  now += FRAME;
  for (let n = 0; n < 1000; n++) {
    const j = jobs.filter((x) => x.at <= now).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!j) break;
    if (j.every) j.at += j.every;
    else drop(j.id);
    j.run();
  }
  drive();
}
