// 換頁、切換、展開這些「操作後的過渡」。公車本身的三態動畫不在這裡（timeline.ts、tuning.ts）。
//
// 元素之間的關係決定怎麼動：
//   前後都在的     從舊位置移到新位置（只用 transform），不淡出淡入
//   只在新畫面的   淡入
//   整頁換掉       整頁推進、推出（navigate）
//   只在舊畫面的   直接離開；不複製殘影，也不會有兩份畫面疊在一起
//
// 效能規則
//   只動 transform 與 opacity，交給合成器，不逐格重排、重繪。版面只在切換的那一刻算一次。
//   只處理畫面上看得到的元素。播完不留圖層、監聽或計時器。
//   播到一半可以再換：從目前的位置接手。
//   系統開了「減少動態效果」：全部直接切換。
import { flushSync } from "react-dom";
import { holdScroll, lockWheel, pinScroll, whenQuiet } from "@/momentum";
import { prefersReducedMotion } from "./motion";
import { GLIDE, GLIDE_POINTS, SPRING, TIME } from "./time";

/** 一進一出的動作裡，淡出、淡入各佔全長的比例 */
const PART = Math.min(0.6, TIME.fade / TIME.move);

/** 時間一律來自 TIME（time.ts）；距離是 px */
export const MOTION = {
  /** 換頁：新的一頁從右邊推進來（shade 是左緣影子的寬度），首頁往左讓畫面寬的 away；返回反過來。寬螢幕改用淡入 fade、上移 rise */
  nav: { dur: TIME.move, away: 0.3, shade: 24, fade: TIME.fade, rise: 12 },
  /** 按下去：縮小到 scale，放開彈回；路線列的箭頭前移 nudge */
  press: { scale: 0.95, down: TIME.tap, up: TIME.fade, nudge: 4 },
  /** 切換語言：舊的字原地淡出（leave），換字，新的字淡入（fade）；位置變了的東西同時移過去 */
  lang: { dur: TIME.move, leave: TIME.move - TIME.fade, fade: TIME.fade },
  /** 展開更早的班次：下方讓出位置，讓到哪一列，那一列才淡入 */
  fold: { dur: TIME.move, fade: TIME.fade },
  /** 切換平日、假日 */
  day: { dur: TIME.move, leave: TIME.move * (0.95 - PART), fade: TIME.fade, rise: 12 },
  /**
   * 切換去程、返程（shift 是 Sami 2026-12-22 選的）。選取塊帶著整件事走，其他東西不會先換完：
   *   一直在的（選取塊、路線軸、你所在的站、卡片下緣、下面的區塊）從頭移到尾，同一個時間與曲線
   *   舊的站名、車：選取塊離開時退場（前 leave）；新的：選取塊快到時進場（從 enter 開始，花 fade）
   *   tint：標籤換色，落在選取塊經過的那一段
   * 比例都是相對 dur
   */
  dir: { dur: TIME.move, shift: 12, leave: PART, enter: 0.95 - PART, fade: PART, tint: { delay: 0.18, dur: PART } },
  /** 定位決定方向時，下面的區塊讓位 */
  settle: { dur: TIME.move },
  /** 打開網站：站點本來就在，路線由上往下連起來；每條路線間隔 routes */
  intro: { dur: TIME.move, routes: TIME.step },
  /** 介紹頁換卡 */
  guide: { dur: TIME.move, fade: TIME.fade, shift: 28 },
  /** 標出離你最近的站：箭頭落下 drop */
  here: { dur: TIME.move, fade: TIME.fade, drop: 14 },
};

const shown = (el: Element) => el.getClientRects().length > 0;
const all = (sel: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(sel)].filter(shown);
const onScreen = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight && r.height > 0;

/** 每個元素同時只有一個位移動畫；換新的之前先收掉舊的 */
const moving = new WeakMap<Element, Animation>();
const stop = (el: Element) => moving.get(el)?.cancel();
function move(el: HTMLElement, from: string, dur: number, easing = GLIDE) {
  stop(el);
  moving.set(el, el.animate({ transform: [from, "none"] }, { duration: dur, easing }));
}
function appear(el: Element, dur: number, { delay = 0, easing = "ease-out" } = {}) {
  // 只給起點，終點用元素自己的樣式（正在離開的車本來就是透明的）
  el.animate([{ opacity: 0, offset: 0 }], { duration: dur, delay, easing, fill: "backwards" });
}

/**
 * 切換畫面，並依「前後都在／只在新畫面」處理 list 裡看得到的元素。
 * key：同一個東西前後的名字；預設是元素本身（沒有被換掉的 DOM）。enter：只在新畫面的怎麼出現。
 */
function relate(change: () => void, list: () => HTMLElement[], dur: number, key: (el: HTMLElement) => unknown = (el) => el, enter?: (el: HTMLElement) => void) {
  const before = new Map<unknown, DOMRect>();
  for (const el of list()) {
    const r = el.getBoundingClientRect(); // 播到一半時就是目前看到的位置
    // 有 enter 的（會換掉的卡片）只認看得到的；同一個元素被推進或推出畫面也要跟著移
    if (!enter || onScreen(r)) before.set(key(el), r);
  }
  list().forEach(stop);
  flushSync(change);
  // 先全部量完再開始動，只重排一次
  const after = list().map((el) => ({ el, r: el.getBoundingClientRect() }));
  for (const { el, r } of after) {
    const b = before.get(key(el));
    if (b) {
      if ((onScreen(b) || onScreen(r)) && Math.abs(b.top - r.top) > 0.5 && Math.abs(b.left - r.left) < 1) move(el, `translateY(${b.top - r.top}px)`, dur);
    } else if (onScreen(r)) enter?.(el);
  }
}

// ── 換頁 ──

/** 還沒走完的推進或推出。end 立刻收尾，並回傳那一頁當時離左緣多遠 */
let push: { end: () => number } | null = null;
/** 上一次被打斷時那一頁停在哪裡；下一次換頁從這裡接手 */
let left: number | undefined;

/** 換頁之前先呼叫：上一次還沒走完就收尾，捲動位置與畫面才是對的 */
export function finishPush() {
  left = push?.end();
}
/** 正在推進或推出：捲動位置由這裡處理，App 不要動 */
export const isPushing = () => !!push;

/**
 * 換頁（hash 空字串是首頁）。
 *   首頁 → 其他頁：新的一頁從右邊推進來，首頁往左讓 away；首頁一直都在（App 只是把它藏起來），不用複製畫面
 *   返回首頁：反過來推出去，走完才真的換頁
 *   寬螢幕換頁靠側邊欄，沒有左右的前後關係：內容淡入、上移 rise
 * 推的時候舊的那一頁留在原本的捲動位置，新的那一頁用 absolute 疊在畫面上對的地方；走完、慣性也結束才換手。
 * 不用 position:fixed：iPhone 的 Safari 會把它裁在狀態列和網址列之間，兩頁的上下緣會對不齊，換手時內容才突然補滿。
 * homeY：首頁捲到哪裡
 */
export function navigate(from: string, to: string, change: () => void, { homeY, wide }: { homeY: number; wide: boolean }) {
  const start = left;
  left = undefined;
  const home = document.querySelector<HTMLElement>("[data-home]");
  const y = to === "" ? homeY : 0;
  // #ride 會自己捲到乘車規定，不固定位置
  if (prefersReducedMotion() || wide || !home || to === "ride" || (from !== "" && to !== "")) {
    flushSync(change);
    if (to !== "ride") holdScroll(y);
    const main = all("main")[0];
    if (!main || to === "" || prefersReducedMotion()) return;
    appear(main, MOTION.nav.fade);
    return move(main, `translateY(${MOTION.nav.rise}px)`, MOTION.nav.dur);
  }

  const { dur, away, shade } = MOTION.nav;
  const opening = to !== "";
  const plays: Animation[] = [];
  let cancel = () => {};
  const mine = {
    end() {
      const x = new DOMMatrix(getComputedStyle(page).transform).e;
      cancel();
      unlock();
      removeEventListener("scroll", place);
      home.style.cssText = page.style.cssText = "";
      home.inert = page.inert = false;
      if (!opening) flushSync(change);
      plays.forEach((a) => a.cancel());
      push = null;
      pinScroll(y);
      return x;
    },
  };
  push = mine;
  home.style.cssText = `display:block!important;${opening ? "" : "position:absolute;left:0;right:0;z-index:0"}`;
  home.inert = opening;
  if (opening) flushSync(change);
  const page = document.querySelector<HTMLElement>("[data-page]")!;
  // 上下多留 120px 的底色：iPhone 的狀態列、浮動網址列後面也看得到頁面，不能透出首頁
  page.style.cssText = `position:${opening ? "absolute;left:0;right:0" : "relative"};min-height:calc(100lvh + 120px);z-index:1;background:var(--background);box-shadow:0 -120px var(--background),0 0 ${shade}px #00000026`;
  // 新的那一頁在畫面上的位置，等於換手後捲到 y 的樣子；文件被捲動時跟著補回來
  const next = opening ? page : home;
  const place = () => void (next.style.top = `${scrollY - y}px`);
  place();
  addEventListener("scroll", place, { passive: true });
  const unlock = lockWheel();
  page.inert = !opening; // 正在離開的那一頁不能再按，免得連按兩次返回就離開網站

  const out = document.documentElement.clientWidth + shade; // 多退一點，影子一開始不露出來
  const x0 = start ?? (opening ? out : 0);
  const x1 = opening ? 0 : out;
  const under = (x: number) => -away * (out - x);
  const slide = (el: Element, a: number, b: number) => plays.push(el.animate({ transform: [`translateX(${a}px)`, `translateX(${b}px)`] }, { duration: dur, easing: GLIDE, fill: "forwards" }));
  slide(page, x0, x1);
  slide(home, under(x0), under(x1));
  plays[0].onfinish = () => {
    if (push === mine) cancel = whenQuiet(() => push === mine && mine.end());
  };
}

// ── 平日、假日 ──

/** 會跟著平日、假日換掉的（data-day）；乘車規定、定位這些卡片一直都在，只讓位 */
const daily = () => all("main [data-day]").filter((el) => onScreen(el.getBoundingClientRect()));
const steady = () => all("main .numo-card").filter((el) => !el.closest("[data-day]"));
let leavingDay: Animation[] = [];
/** 選取塊先走（由呼叫的人立刻換），舊的退完才換內容，新的在選取塊快到時進場。退到一半又換：從目前的樣子接著退 */
export function switchDay(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  const { dur, leave, fade, rise } = MOTION.day;
  const seen = daily().map((el) => [el, Number(getComputedStyle(el).opacity)] as const);
  leavingDay.forEach((a) => a.cancel());
  const out = seen.map(([el, o]) => el.animate({ opacity: [o, 0] }, { duration: leave, easing: "ease-in", fill: "forwards" }));
  leavingDay = out;
  const swap = () => {
    relate(change, steady, dur - leave);
    out.forEach((a) => a.cancel());
    leavingDay = [];
    for (const el of daily()) {
      appear(el, fade);
      move(el, `translateY(${rise}px)`, dur - leave);
    }
  };
  if (out.length) out[0].onfinish = swap;
  else swap();
}

// ── 按下去的回饋 ──

export const PRESSABLE = 'a[href],button,[role="radio"],summary';
const held = new Map<HTMLElement, Animation>();
export function pressDown(el: HTMLElement) {
  if (prefersReducedMotion() || held.has(el)) return;
  // 整列寬的元素縮放幅度減半，不然兩端會移動太多
  const s = el.offsetWidth > 200 ? (1 + MOTION.press.scale) / 2 : MOTION.press.scale;
  const o = { duration: MOTION.press.down, easing: "ease-out", fill: "forwards" as const };
  held.set(el, el.animate({ transform: `scale(${s})` }, o));
  const arrow = el.querySelector<HTMLElement>(":scope > img:last-child");
  if (arrow) held.set(arrow, arrow.animate({ transform: `translateX(${MOTION.press.nudge}px)` }, o));
}
export function pressUp() {
  for (const [el, a] of held) {
    const from = getComputedStyle(el).transform;
    a.cancel();
    if (el.isConnected) el.animate({ transform: [from, "none"] }, { duration: MOTION.press.up, easing: SPRING });
  }
  held.clear();
}

// ── 展開更早的班次 ──

/** 回傳 true 表示已經接手，瀏覽器不要自己開合 */
export function toggleFold(summary: HTMLElement): boolean {
  const box = summary.closest("details");
  const body = summary.nextElementSibling;
  if (!box || !body || prefersReducedMotion()) return false;
  const card = box.closest(".numo-card");
  // 會被推開的：同一張卡裡接在後面的，以及後面的卡片。清單本身是新出現的，等讓出那一列的位置才淡入
  const below = () => {
    const out: HTMLElement[] = [];
    for (let n = box.nextElementSibling; n; n = n.nextElementSibling) out.push(n as HTMLElement);
    return [...out, ...all("main .numo-card").filter((c) => card && card.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)];
  };
  relate(() => (box.open = !box.open), below, MOTION.fold.dur);
  if (!box.open) return true;
  const { dur, fade } = MOTION.fold;
  const area = body.getBoundingClientRect();
  for (const c of body.children) {
    const r = c.getBoundingClientRect();
    const delay = dur * when((r.top + r.height / 2 - area.top) / area.height);
    appear(c, Math.max(fade / 2, Math.min(fade, dur - delay)), { delay });
  }
  return true;
}

// ── 去程、返程 ──

/** 目前這個方向的卡片（正在退場的那一頁是 inert，不算） */
const chart = () => all('main [role="group"]:not([inert]) > .numo-card')[0];
/** 路線圖下面的區塊：站數不同時跟著讓位 */
const under = () => {
  const card = chart();
  return all("main section, main ul.numo-card, main #route-info, footer").filter(
    (x) => card && !x.contains(card) && card.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING && !x.parentElement?.closest("section,#route-info"),
  );
};

/** 卡片下緣的圓角高度（要小於最後一站的字到卡片下緣的距離，不蓋到字）、陰影往外的範圍、左右多蓋的寬度 */
const EDGE = { cap: 27, shadow: 30, side: 20 };
const edges = new WeakMap<HTMLElement, { el: HTMLElement; cap: HTMLElement }>();
/** 卡片下緣目前看起來在哪裡（播到一半時以正在移動的下緣為準） */
const bottomOf = (card: HTMLElement) => (edges.get(card)?.cap ?? card).getBoundingClientRect().bottom;
/** 收掉還在走的下緣 */
function dropEdge(card: HTMLElement) {
  edges.get(card)?.el.remove();
  edges.delete(card);
  card.style.position = "";
}
/**
 * 站數不同時，卡片的下緣從舊位置移到新位置，和其他東西同一個節奏；不逐格改高度。
 * 做法：放一條不透明的「下緣」（頁面底色＋卡片的下半截），用 transform 移到定位，播完拿掉。
 *   變高：蓋在新的站上面，往下移時把站一列一列露出來
 *   變矮：墊在站名下面、卡片底色上面（放在卡片最前面），往上收
 */
function moveEdge(card: HTMLElement, from: number, dur: number) {
  const r = card.getBoundingClientRect();
  const by = from - r.bottom;
  if (Math.abs(by) < 1) return;
  const { cap, shadow } = EDGE;
  // 不超出螢幕，免得頁面多出左右捲動
  const side = Math.max(0, Math.min(EDGE.side, r.left, document.documentElement.clientWidth - r.right));
  const grow = by < 0;
  const body = cap + Math.max(by, 0);
  const tail = shadow + Math.max(-by, 0);
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:absolute;left:${-side}px;right:${-side}px;bottom:${-tail}px;height:${body + tail}px;overflow:hidden;background:var(--background);pointer-events:none;${grow ? "z-index:10" : ""}`;
  const lower = document.createElement("div");
  lower.className = "numo-card";
  lower.style.cssText = `position:absolute;left:${side}px;right:${side}px;bottom:${tail}px;height:${body + 100}px`;
  el.append(lower);
  dropEdge(card);
  card.style.position = "relative";
  if (grow) card.append(el);
  else card.prepend(el);
  const mine = { el, cap: lower };
  edges.set(card, mine);
  const done = () => {
    if (edges.get(card) === mine) dropEdge(card);
  };
  const a = el.animate({ transform: [`translateY(${by}px)`, "none"] }, { duration: dur, easing: GLIDE });
  a.onfinish = a.oncancel = done;
}
/** 換方向：下面的區塊與卡片下緣一起讓位。回傳新的卡片，與卡片下緣原本的位置 */
function resize(change: () => void, dur: number) {
  const old = chart();
  const from = old && bottomOf(old);
  relate(change, under, dur);
  if (old) dropEdge(old);
  const card = chart();
  if (card && from !== undefined) moveEdge(card, from, dur);
  return { card, from: from ?? 0 };
}

/** 走到 p（0～1）時是時間的幾成：東西被卡片下緣露出、蓋住的時刻 */
function when(p: number) {
  const [x1, y1, x2, y2] = GLIDE_POINTS;
  const at = (u: number, a: number, b: number) => 3 * u * (1 - u) ** 2 * a + 3 * u * u * (1 - u) * b + u ** 3;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid, y1, y2) < p) lo = mid;
    else hi = mid;
  }
  return at(lo, x1, x2);
}

/** 相對卡片頂端的位置：頁面變短、捲動位置被夾住時也不受影響 */
type Spot = { el: HTMLElement; x: number; y: number; h: number };
const spots = (sel: string, card: HTMLElement): Spot[] => {
  const c = card.getBoundingClientRect();
  return all(sel, card).map((el) => {
    const r = el.getBoundingClientRect();
    return { el, x: r.left - c.left, y: r.top - c.top, h: r.height };
  });
};
const same = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && a.el.dataset.node === b.el.dataset.node;
const isHere = (el: HTMLElement) => !!el.querySelector("[data-here]");
const opacityOf = (el?: Element) => (el ? Number(getComputedStyle(el).opacity) : 1);
const shiftOf = (el?: Element) => (el ? new DOMMatrix(getComputedStyle(el).transform).e : 0);

/** 正在進行的換方向：退場的那一頁與播放中的動畫 */
let turn: { group: HTMLElement; plays: Animation[]; end: () => void } | null = null;

export function switchDir(change: () => void, forward: boolean) {
  const old = chart();
  if (!old || prefersReducedMotion()) return flushSync(change);
  const { dur, shift, leave, enter, fade } = MOTION.dir;
  const way = forward ? 1 : -1;
  const thumb = all("main [data-thumb]")[0];

  // 1. 記下現在看到的樣子（上一次還沒播完就從半路接手）
  const names = (c: HTMLElement) => all('[data-swap]:not([data-swap="car"])', c).filter((el) => !isHere(el));
  const was = {
    thumb: shiftOf(thumb),
    tracks: spots("[data-track]", old),
    nodes: spots("[data-node]", old),
    swaps: spots("[data-swap]", old),
    here: spots("[data-swap]", old).find((s) => isHere(s.el)),
    seen: opacityOf(names(old)[0]),
    back: turn ? opacityOf(turn.group) : 0,
  };
  turn?.end();

  // 2. 換頁。舊的那一頁先留著，蓋在新的上面退場：只留站名、車、只有它才有的站點，其他都由新的那一頁接手
  const group = old.parentElement!;
  const { card, from } = resize(() => {
    group.inert = true;
    group.style.cssText = "display:block!important;position:absolute;inset:0 0 auto;z-index:15;pointer-events:none;visibility:hidden";
    change();
  }, dur);
  const plays: Animation[] = [];
  const play = (el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) => plays.push(el.animate(frames, { fill: "backwards", ...o }));
  const kept: HTMLElement[] = [];
  // 疊放順序用樣式設，不放進影格：影格裡有 z-index，整段動畫就不能交給 GPU
  const lifted: HTMLElement[] = [];
  const lift = (el: HTMLElement, z: number) => {
    el.style.zIndex = String(z);
    lifted.push(el);
  };
  const end = () => {
    turn = null;
    plays.forEach((a) => a.cancel());
    kept.forEach((el) => el.style.removeProperty("visibility"));
    lifted.forEach((el) => el.style.removeProperty("z-index"));
    group.style.cssText = "";
    group.inert = false;
  };
  if (!card || card === old) return end();
  turn = { group, plays, end };
  // 原本藏著的那一頁顯示時，狀態膠囊會各自再浮現一次；這裡統一由下面的節奏帶
  for (const a of card.getAnimations({ subtree: true })) if (a instanceof CSSTransition) a.finish();
  const now = { tracks: spots("[data-track]", card), nodes: spots("[data-node]", card), swaps: spots("[data-swap]", card) };
  const top = card.getBoundingClientRect().top;
  const [h0, h1] = [from - top, card.offsetHeight];

  // 3. 一直都在的：選取塊、路線軸、你所在的站，從頭移到尾
  if (thumb) {
    const to = shiftOf(thumb);
    play(thumb, [{ transform: `translateX(${was.thumb}px)` }, { transform: `translateX(${to}px)` }], { duration: dur, easing: GLIDE });
  }
  now.tracks.forEach((n, k) => {
    const o = was.tracks[k];
    if (!o || (Math.abs(o.y - n.y) < 1 && Math.abs(o.h - n.h) < 1)) return;
    n.el.style.transformOrigin = "top";
    play(n.el, [{ transform: `translateY(${o.y - n.y}px) scaleY(${o.h / n.h})` }, { transform: "none" }], { duration: dur, easing: GLIDE });
  });
  const here = was.here && now.swaps.find((s) => isHere(s.el));
  if (was.here && here) {
    // 蓋在正在退場的站名上面走過去
    lift(here.el, 20);
    play(here.el, [{ transform: `translateY(${was.here.y - here.y}px)` }, { transform: "none" }], { duration: dur, easing: GLIDE });
  }

  // 4. 舊的退場
  const out = dur * leave;
  for (const s of [...was.swaps, ...was.nodes]) {
    if ((here && s === was.here) || (here && isHere(s.el)) || now.nodes.some((n) => same(n, s))) continue;
    s.el.style.visibility = "visible";
    kept.push(s.el);
    const car = s.el.dataset.swap === "car";
    if (s.el.dataset.swap && !car) play(s.el, [{ transform: "none" }, { transform: `translateX(${-way * shift}px)` }], { duration: out, easing: "ease-in", fill: "both" });
    // 卡片往上收時，被下緣追上之前就要退完
    if (!car && h0 > h1 && s.y + s.h > h1) play(s.el, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.min(out, Math.max(80, dur * when((h0 - s.y - s.h) / (h0 - h1)))), fill: "both" });
  }
  play(group, [{ opacity: was.seen }, { opacity: 0 }], { duration: out, easing: "ease-in", fill: "both" });

  // 5. 新的進場；卡片往下展開才露出來的站，等下緣走過那一列
  const come = (el: Element, bottom: number) => {
    const lip = h1 > h0 && bottom + 6 > h0 ? when(Math.min(1, (bottom + 6 - h0) / (h1 - h0))) : 0;
    const delay = dur * Math.max(was.back ? 0 : enter, lip);
    const o = { delay, duration: Math.max(dur * 0.25, Math.min(dur * fade, dur - delay)), easing: "ease-out" };
    play(el, [{ opacity: lip ? 0 : was.back, offset: 0 }], o);
    return o;
  };
  for (const s of now.swaps) {
    if (s === here) continue;
    if (s.el.dataset.swap === "car") {
      // 車的藍線在站點下面、藍點在站點上面：要逐件淡入，整台一起淡入會改變前後順序，藍點被站點蓋住
      for (const part of s.el.children) come(part, 0);
      continue;
    }
    const o = come(s.el, s.y + s.h);
    lift(s.el, 11);
    play(s.el, [{ transform: `translateX(${way * shift}px)` }, { transform: "none" }], o);
  }
  for (const n of now.nodes) {
    const o = was.nodes.find((o) => Math.abs(o.x - n.x) < 1 && Math.abs(o.y - n.y) < 1);
    if (!o) come(n.el, n.y + n.h);
    // 站點本來就在，只有「下一站」的淡藍是新的：淡藍跟新的站名一起出現
    else if (n.el.dataset.node && !same(o, n) && n.el.lastElementChild) come(n.el.lastElementChild, n.y + n.h);
  }

  // 6. 全部播完才收：中途不移除東西
  const mine = turn;
  void Promise.allSettled(plays.map((a) => a.finished)).then(() => turn === mine && end());
}

/** 定位決定方向的那一刻：站數可能和預留的位置不同，下面的區塊與卡片下緣用移的，不跳動 */
export function settleDir(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  resize(change, MOTION.settle.dur);
}

// ── 換語言 ──

/** 正在換成另一種語言：數字本身沒變，不滾 */
let translating = false;
/** 會變的字換上時從下面滾上來（倒數的數字、語言按鈕） */
export function rollIn(el: Element) {
  if (translating || prefersReducedMotion()) return;
  el.animate({ opacity: [0, 1], transform: ["translateY(0.5em)", "none"] }, { duration: TIME.fade, easing: "ease-out" });
}

/** 整塊一起換的：字的長短會帶著旁邊的圖示、時刻移動，分開換會跳一下 */
const WHOLE = '[data-lang], dl, [data-swap="name"]';
/** 畫面上會跟著語言換的字，各取最外層的那一個元素。沒有字母、中文的（時刻、路線號碼）不動 */
function words(): Set<HTMLElement> {
  const found = new Set<HTMLElement>();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    let el = walk.currentNode.parentElement!;
    if (!/[A-Za-z\u4e00-\u9fff]/.test(walk.currentNode.nodeValue!) || el.closest(".sr-only, [data-lang-face]")) continue;
    // 句子裡的一小段（不拆行的詞、單位）跟著整句
    while (getComputedStyle(el).display === "inline" && el.parentElement) el = el.parentElement;
    el = el.closest<HTMLElement>(WHOLE) ?? el;
    if (!found.has(el) && shown(el) && onScreen(el.getBoundingClientRect())) found.add(el);
  }
  for (const el of found) for (let p = el.parentElement; p; p = p.parentElement) if (found.has(p)) found.delete(el);
  return found;
}

/** 字正在淡出、還沒換 */
let leavingLang: { el: HTMLElement; a: Animation }[] = [];

/**
 * 換語言。畫面還是同一個，所以只有字換：舊的淡出，換字，新的淡入；路線、站點、車、按鈕、卡片都留在原地。
 * 字變長變短而移動的卡片、路線軸用移的，卡片下緣一起走。
 * change 是 null：換到一半又按回來，字從目前的樣子淡回來
 */
export function switchLang(change: (() => void) | null) {
  const { dur, leave, fade } = MOTION.lang;
  const was = leavingLang.map(({ el, a }) => ({ el, o: getComputedStyle(el).opacity, a }));
  leavingLang = [];
  if (!change || prefersReducedMotion()) {
    was.forEach(({ a }) => a.cancel());
    if (change) return flushSync(change);
    for (const { el, o } of was) el.animate([{ opacity: o, offset: 0 }], { duration: fade, easing: "ease-out" });
    return;
  }
  turn?.end();
  const out = [...words()].map((el) => ({ el, a: el.animate({ opacity: [getComputedStyle(el).opacity, "0"] }, { duration: leave, easing: "ease-in", fill: "forwards" }) }));
  was.forEach(({ a }) => a.cancel());
  leavingLang = out;

  const swap = () => {
    leavingLang = [];
    const blocks = () => all("main .numo-card, footer, [data-guide-art]");
    const lanes = () => all("[data-lane]");
    const tops = new Map(blocks().map((el) => [el, el.getBoundingClientRect()]));
    const lefts = new Map(lanes().map((el) => [el, el.getBoundingClientRect().left]));
    [...blocks(), ...lanes()].forEach(stop);
    translating = true;
    flushSync(change);
    translating = false;
    // 狀態膠囊自己也會做一次換字，這裡統一由下面的淡入帶
    for (const a of document.getAnimations()) if (a instanceof CSSAnimation && a.animationName.startsWith("swap-")) a.finish();
    // 先全部量完再開始動，只重排一次
    const now = blocks().map((el) => ({ el, r: el.getBoundingClientRect(), b: tops.get(el) }));
    const side = lanes().map((el) => ({ el, x: (lefts.get(el) ?? 0) - el.getBoundingClientRect().left, known: lefts.has(el) }));
    const come = new Set([...out.map(({ el }) => el).filter((el) => el.isConnected), ...words()]);
    out.forEach(({ a }) => a.cancel());
    for (const el of come) appear(el, fade);
    const shifted = now.some(({ r, b }) => b && (Math.abs(b.top - r.top) > 0.5 || Math.abs(b.height - r.height) > 0.5));
    for (const { el, r, b } of now) {
      if (!shifted || !b || !(onScreen(b) || onScreen(r))) continue;
      if (Math.abs(b.height - r.height) > 0.5 && el.matches(".numo-card")) moveEdge(el, r.bottom + b.height - r.height, dur - leave);
      // 沒移動的也給一個原地的位移：每一塊各自成一層，上一張卡片的下緣才不會蓋到下一張
      move(el, `translateY(${b.top - r.top}px)`, dur - leave);
    }
    for (const { el, x, known } of side) if (known && Math.abs(x) > 0.5) move(el, `translateX(${x}px)`, dur - leave);
  };
  if (out.length) out[0].a.onfinish = swap;
  else swap();
}

// ── 打開網站的進場 ──

export function intro() {
  if (prefersReducedMotion()) return;
  all("[data-track]").forEach((t, k) => {
    t.style.transformOrigin = "top";
    t.animate({ transform: ["scaleY(0)", "none"] }, { duration: MOTION.intro.dur, delay: k * MOTION.intro.routes, easing: GLIDE, fill: "backwards" });
  });
}

// ── 介紹頁換卡 ──

export function guideStep(change: () => void) {
  flushSync(change);
  const card = document.querySelector<HTMLElement>("[data-guide-card]");
  if (!card || prefersReducedMotion()) return;
  appear(card, MOTION.guide.fade);
  move(card, `translateX(${MOTION.guide.shift}px)`, MOTION.guide.dur);
}

// ── 離你最近的站 ──

/** 定位比畫面晚到時才播；和畫面一起出現的不用 */
export function markHere() {
  if (prefersReducedMotion()) return;
  for (const pill of all("[data-here]")) {
    pill.style.transformOrigin = "left";
    appear(pill, MOTION.here.fade);
    move(pill, "scale(.85)", MOTION.here.dur, SPRING);
    pill.nextElementSibling?.animate({ transform: [`translateY(${-MOTION.here.drop}px)`, "none"] }, { duration: MOTION.here.dur, easing: SPRING });
  }
}
