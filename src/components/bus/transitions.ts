// 換頁、切換、展開這些「操作後的過渡」。公車本身的三態動畫不在這裡（timeline.ts、tuning.ts）。
//
// 元素之間的關係決定怎麼動：
//   前後都在的     從舊位置移到新位置（只用 transform），不淡出淡入
//   只在新畫面的   淡入
//   只在舊畫面的   直接離開；不複製殘影，也不會有兩份畫面疊在一起
//
// 效能規則
//   只動 transform 與 opacity，交給合成器，不逐格重排、重繪。版面只在切換的那一刻算一次。
//   只處理畫面上看得到的元素。播完不留圖層、監聽或計時器。
//   播到一半可以再換：從目前的位置接手。
//   系統開了「減少動態效果」：全部直接切換。
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./motion";

const IOS = "cubic-bezier(.32,.72,0,1)";
const SPRING = "cubic-bezier(.34,1.35,.64,1)";

/** 時間是 ms，距離是 px */
export const MOTION = {
  /** 進路線頁：標題從列表移到頁首，走過之後（wait）新頁內容才淡入、上移 rise。返回：首頁原樣出現，剛才那一列從 scale 放開 */
  nav: { dur: 380, wait: 70, fade: 180, rise: 12, scale: 0.97 },
  /** 按下去：縮小到 scale，放開彈回；路線列的箭頭前移 nudge */
  press: { scale: 0.95, down: 90, up: 320, nudge: 4 },
  /** 展開更早的班次 */
  fold: { dur: 300, stagger: 24, fade: 160 },
  /** 切換平日、假日 */
  day: { dur: 340, fade: 200, rise: 12 },
  /**
   * 切換去程、返程：站名與車往切換的方向滑換，圓牌、路線軸不動（dur、shift 是 Sami 2026-12-22 選的）。
   * 上方的選取塊、站名、車、卡片下緣、下面的區塊全部用同一個時間與曲線，每一刻走的比例都一樣
   */
  dir: { dur: 550, shift: 12 },
  /** 定位決定方向時，下面的區塊讓位 */
  settle: { dur: 300 },
  /** 打開網站：站點本來就在，路線由上往下連起來；每條路線間隔 routes */
  intro: { dur: 460, routes: 60 },
  /** 介紹頁換卡 */
  guide: { dur: 320, fade: 200, shift: 28 },
  /** 標出離你最近的站：箭頭落下 drop */
  here: { dur: 420, drop: 14 },
};

const shown = (el: Element) => el.getClientRects().length > 0;
const all = (sel: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(sel)].filter(shown);
const onScreen = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight && r.height > 0;

/** 每個元素同時只有一個位移動畫；換新的之前先收掉舊的 */
const moving = new WeakMap<Element, Animation>();
const stop = (el: Element) => moving.get(el)?.cancel();
function move(el: HTMLElement, from: string, dur: number, easing = IOS) {
  stop(el);
  moving.set(el, el.animate({ transform: [from, "none"] }, { duration: dur, easing }));
}
/** from：接在別的內容後面換上來的從 SOFT 開始，畫面不會有一瞬間是空的；原本沒有東西的地方才從 0 開始 */
const SOFT = 0.35;
function appear(el: Element, dur: number, { delay = 0, from = 0, easing = "ease-out" } = {}) {
  // 只給起點，終點用元素自己的樣式（正在離開的車本來就是透明的）
  el.animate([{ opacity: from, offset: 0 }], { duration: dur, delay, easing, fill: "backwards" });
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

// ── 進出路線頁 ──

/** 最後按下的元素 */
let pressed: HTMLElement | null = null;
const rowTitle = (hash: string) => all(`ul.numo-card a[href="#${hash}"] span.text-xl`)[0];
/** 文字本身的外框（標題元素會撐滿整列） */
function textBox(el: HTMLElement) {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect();
}

export function navigate(from: string, to: string, change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  if (to === "") {
    // 返回：首頁一直都在，不必再演一次；只讓剛才進去的那一列回彈，看得出自己從哪裡回來
    flushSync(change);
    const row = rowTitle(from)?.closest<HTMLElement>("a");
    if (row && onScreen(row.getBoundingClientRect())) move(row, `scale(${MOTION.nav.scale})`, MOTION.press.up, SPRING);
    return;
  }
  // 按的就是那一列時，標題才移過去；從圓牌、側邊欄進來沒有對應的標題
  const row = rowTitle(to);
  const a = row && pressed?.contains(row) ? textBox(row) : undefined;
  flushSync(change);
  const main = all("main")[0];
  const title = all("header h1")[0];
  const b = a && title && textBox(title);
  if (main) {
    const { dur, wait, fade, rise } = MOTION.nav;
    appear(main, fade, { delay: b ? wait : 0 });
    move(main, `translateY(${rise}px)`, dur);
  }
  if (!a || !b) return;
  title.style.cssText += ";position:relative;z-index:10;transform-origin:0 0";
  move(title, `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.height / b.height})`, MOTION.nav.dur);
}

// ── 平日、假日 ──

/** 路線卡平日與假日是不同的元素，用標題認 */
const cardKey = (c: HTMLElement) => c.querySelector("h2,h3")?.textContent ?? "days";
export function switchDay(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  relate(change, () => all("main .numo-card"), MOTION.day.dur, cardKey, (el) => {
    appear(el, MOTION.day.fade, { from: SOFT });
    move(el, `translateY(${MOTION.day.rise}px)`, MOTION.day.dur);
  });
}

// ── 按下去的回饋 ──

export const PRESSABLE = 'a[href],button,[role="radio"],summary';
const held = new Map<HTMLElement, Animation>();
export function pressDown(el: HTMLElement) {
  pressed = el;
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
  // 會被推開的：同一張卡裡接在後面的，以及後面的卡片。清單本身是新出現的，等讓出位置才淡入
  const below = () => {
    const out: HTMLElement[] = [];
    for (let n = box.nextElementSibling; n; n = n.nextElementSibling) out.push(n as HTMLElement);
    return [...out, ...all("main .numo-card").filter((c) => card && card.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)];
  };
  relate(() => (box.open = !box.open), below, MOTION.fold.dur);
  if (box.open) [...body.children].forEach((c, i) => appear(c as HTMLElement, MOTION.fold.fade, { delay: 60 + i * MOTION.fold.stagger }));
  return true;
}

// ── 去程、返程 ──

const chart = () => all('main [role="group"] > .numo-card')[0];
/** 路線圖下面的區塊：站數不同時跟著讓位 */
const under = () => {
  const card = chart();
  return all("main section, main ul.numo-card, main #route-info, footer").filter(
    (x) => card && !x.contains(card) && card.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING && !x.parentElement?.closest("section,#route-info"),
  );
};

/** 卡片下緣的圓角高度（要小於最後一站的字到卡片下緣的距離，不蓋到字）、陰影往外的範圍、左右多蓋的寬度 */
const EDGE = { cap: 27, shadow: 30, side: 20 };
let edge: { el: HTMLElement; cap: HTMLElement } | null = null;
/** 卡片下緣目前看起來在哪裡（播到一半時以正在移動的下緣為準） */
const bottomOf = (card: HTMLElement) => (edge?.el.isConnected ? edge.cap : card).getBoundingClientRect().bottom;
/**
 * 站數不同時，卡片的下緣從舊位置移到新位置，和其他東西同一個節奏；不逐格改高度。
 * 做法：放一條不透明的「下緣」（頁面底色＋卡片的下半截），用 transform 移到定位，播完拿掉。
 *   變高：蓋在新的站上面，往下移時把站一列一列露出來
 *   變矮：墊在站名下面、卡片底色上面，往上收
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
  el.style.cssText = `position:absolute;left:${-side}px;right:${-side}px;bottom:${-tail}px;height:${body + tail}px;overflow:hidden;background:var(--background);pointer-events:none;z-index:${grow ? 10 : -1}`;
  const lower = document.createElement("div");
  lower.className = "numo-card";
  lower.style.cssText = `position:absolute;left:${side}px;right:${side}px;bottom:${tail}px;height:${body + 100}px`;
  el.append(lower);
  card.style.position = "relative";
  card.style.isolation = "isolate";
  card.append(el);
  const mine = { el, cap: lower };
  edge = mine;
  const done = () => {
    el.remove();
    if (edge !== mine) return;
    edge = null;
    card.style.position = card.style.isolation = "";
  };
  const a = el.animate({ transform: [`translateY(${by}px)`, "none"] }, { duration: dur, easing: IOS });
  a.onfinish = a.oncancel = done;
}
/** 換方向：下面的區塊與卡片下緣一起讓位。回傳新的卡片 */
function resize(change: () => void, dur: number) {
  const old = chart();
  const from = old && bottomOf(old);
  relate(change, under, dur);
  edge?.el.remove();
  if (old) old.style.position = old.style.isolation = "";
  edge = null;
  const card = chart();
  if (card && from !== undefined) moveEdge(card, from, dur);
  return card;
}

export function switchDir(change: () => void, forward: boolean) {
  const old = chart();
  if (!old || prefersReducedMotion()) return flushSync(change);
  const { dur, shift } = MOTION.dir;
  const card = resize(change, dur);
  if (!card || card === old) return;
  // 原本藏著的那一頁顯示時，狀態膠囊會各自再浮現一次；這裡統一由下面的節奏帶
  for (const a of card.getAnimations({ subtree: true })) if (a instanceof CSSTransition) a.finish();
  // 圓牌、路線軸、站點兩個方向都有，原地不動；換掉的只有站名、狀態與車
  const swap = all("[data-swap]", card).map((el) => ({ el, r: el.getBoundingClientRect() }));
  for (const { el, r } of swap) {
    // 車的藍線在站點下面、藍點在站點上面：要逐件淡入，整台一起淡入會改變前後順序，藍點被站點蓋住
    if (el.dataset.swap === "car") {
      // 車的外層可能沒有高度（路線頁），不看外層在不在畫面上；車最多幾台，全部播
      for (const part of el.children) appear(part, dur, { easing: IOS });
      continue;
    }
    if (!onScreen(r)) continue;
    appear(el, dur, { from: SOFT, easing: IOS });
    move(el, `translateX(${forward ? shift : -shift}px)`, dur);
  }
}

/** 定位決定方向的那一刻：站數可能和預留的位置不同，下面的區塊與卡片下緣用移的，不跳動 */
export function settleDir(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  resize(change, MOTION.settle.dur);
}

// ── 打開網站的進場 ──

export function intro() {
  if (prefersReducedMotion()) return;
  all("[data-track]").forEach((t, k) => {
    t.style.transformOrigin = "top";
    t.animate({ transform: ["scaleY(0)", "none"] }, { duration: MOTION.intro.dur, delay: k * MOTION.intro.routes, easing: IOS, fill: "backwards" });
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
    appear(pill, MOTION.here.dur * 0.5);
    move(pill, "scale(.85)", MOTION.here.dur, SPRING);
    pill.nextElementSibling?.animate({ transform: [`translateY(${-MOTION.here.drop}px)`, "none"] }, { duration: MOTION.here.dur, easing: SPRING });
  }
}
