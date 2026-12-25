// 頁內操作（換方向、換平日假日、換語言、展開班次……）共用的一套規則。每個操作只寫「哪些東西怎麼進出」，其他都在這裡：
//
//   一次只演一個    同一種操作還沒走完又按：從畫面現在的樣子接手，不先跳到終點。
//                   不同的操作：等前一個走完再開始（最多 TIME.move），兩套動畫不會搶同一個東西。
//   收得乾淨        動畫、暫時的樣式、放進去的元素都記在這個操作（Scene）上，收尾時一次還原。
//   版面用移的      內容換了、高度變了，每一塊從舊位置移到新位置（reflow），卡片下緣一起走，不逐格重排。
//   只碰自己那一頁  兩頁同時在畫面上時（換頁途中），只找使用者正在操作的那一頁。
//   時間到才換內容  用自己的時鐘（after），不掛在某個元素的動畫上：那個元素被拿掉，內容也照樣換完。
import { GLIDE, GLIDE_POINTS, TIME } from "./time";

export const shown = (el: Element) => el.getClientRects().length > 0;
export const all = (sel: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(sel)].filter(shown);
export const onScreen = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight && r.height > 0;
export const opacityOf = (el: Element) => Number(getComputedStyle(el).opacity);
/** 使用者正在操作的那一頁（App 標 data-on；正在離開的、藏起來的不算） */
export const page = (): ParentNode => document.querySelector("[data-on]") ?? document;

/** 畫面的時鐘：ms 之後結束，和同時開始的動畫落在同一格。沒有動到任何東西 */
export function clock(ms: number, done: () => void): Animation {
  const a = document.documentElement.animate([], { duration: ms, fill: "both" });
  a.finished.then(done, () => {}); // 取消的不算
  return a;
}

/** 走到 p（0～1）時是時間的幾成：東西被卡片下緣露出、蓋住的時刻 */
export function when(p: number) {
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

/** 路線圖目前這個方向的卡片（正在退場的那一張標了 data-out，不算） */
export const CHART = 'main [role="group"]:not([data-out]) > .numo-card';
/** 版面上的一塊一塊：上面的東西變高變矮時，會被推著走的 */
const BLOCK = `main > *, main section, main .numo-card, main .numo-card > *, main .numo-card button, main details ~ *, main :has(> details) ~ *, [data-lane], [data-guide-art], footer`;
/** 去程、返程的卡片是兩個元素、同一張卡 */
const keyOf = (el: Element) => (el.matches(CHART) ? "chart" : el);

/** 卡片下緣：圓角的高度（路線圖；其他卡片用自己的下內距，不蓋到字）與寬度、中間少蓋多少（字和按鈕的陰影在那裡）、陰影往外的範圍、左右多蓋的寬度 */
const EDGE = { cap: 27, corner: 28, notch: 10, shadow: 30, side: 20 };
const edges = new WeakMap<Element, HTMLElement>();
/** 卡片下緣目前看起來在哪裡（播到一半時以正在移動的下緣為準） */
const bottomOf = (card: Element) => (edges.get(card) ?? card).getBoundingClientRect().bottom;

/** 正在演的操作 */
let now: Scene | null = null;

type Seat = { el: HTMLElement; r: DOMRect; h: number };
function seats(root: ParentNode) {
  const m = new Map<unknown, Seat>();
  for (const el of all(BLOCK, root)) {
    if (el.closest("[data-out]")) continue;
    const r = el.getBoundingClientRect();
    m.set(keyOf(el), { el, r, h: bottomOf(el) - r.top });
  }
  return m;
}

class Scene {
  /** 還沒換上的內容；換好就清掉 */
  change?: () => void;
  /** 舊的還在退場時，剛出現的東西一起退 */
  join?: (els: HTMLElement[]) => void;
  private plays: Animation[] = [];
  private moves: Animation[] = [];
  private undo: (() => void)[] = [];
  private unmove: (() => void)[] = [];
  private clocks: Animation[] = [];
  private len = 0;
  private over = false;

  constructor(
    /** 哪一種操作；展開班次用那個 details 本身，兩個不同的互相要等 */
    readonly kind: unknown,
    readonly root: ParentNode,
  ) {}

  play(el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) {
    const a = el.animate(frames, { fill: "backwards", ...o });
    this.plays.push(a);
    this.len = Math.max(this.len, Number(o.delay ?? 0) + Number(o.duration));
    return a;
  }
  /**
   * 淡入到元素自己的不透明度，從 from 開始。
   * 終點一定要寫明：Safari 遇到外層換顏色時，會把播到一半的濃淡當成終點，字就停在快看不見的樣子（Chrome 不會）。
   * live 是例外，給車和「下一站」用：它們的不透明度會跟著資料變，要一路跟到最新的；外層不會換顏色
   */
  appear(el: Element, duration: number, { from = 0, delay = 0, live = false } = {}) {
    this.play(el, live ? [{ opacity: from, offset: 0 }] : [{ opacity: from }, { opacity: opacityOf(el) }], { duration, delay, easing: "ease-out" });
  }
  /** 暫時的樣式 */
  style(el: HTMLElement, css: Record<string, string>, undo = this.undo) {
    for (const [k, v] of Object.entries(css)) {
      el.style.setProperty(k, v.replace("!important", ""), v.endsWith("!important") ? "important" : "");
      undo.push(() => el.style.removeProperty(k));
    }
  }
  /** 收尾時要還原的事 */
  later(f: () => void) {
    this.undo.push(f);
  }

  /** ms 之後做 f；這個操作被接手就不做了 */
  after(ms: number, f: () => void) {
    this.clocks.push(clock(ms, () => {
      if (this.over) return;
      this.len = Math.max(0, this.len - ms);
      f();
    }));
  }
  /** 東西都排好了：最後一個走完就收尾，換排隊的下一個 */
  close(done?: () => void) {
    this.after(this.len, () => {
      done?.();
      this.end();
      next();
    });
  }
  /** 整段倒著走（展開到一半又收起） */
  reverse() {
    for (const a of [...this.plays, ...this.moves, ...this.clocks]) a.reverse();
  }
  /** 立刻收掉：動畫、樣式、放進去的東西都還原。畫面會回到最後的樣子，要接手的人先記下現在的位置 */
  end() {
    if (this.over) return;
    this.over = true;
    this.stopMoves();
    for (const a of [...this.plays, ...this.clocks]) a.cancel();
    for (const f of this.undo.reverse()) f();
    if (now === this) now = null;
  }
  private stopMoves() {
    for (const a of this.moves) a.cancel();
    for (const f of this.unmove.reverse()) f();
    this.moves = [];
    this.unmove = [];
  }

  /**
   * 換內容，並把每一塊從「現在看到的位置」移到新位置；卡片高度變了，下緣也用移的。
   * 外層帶著走的那一段，裡面的不重複算，所以一次通常只有一兩塊在動。
   * skip：換的時候看不到、有自己的進場的，不用移。
   * 回傳換之前每一塊的樣子
   */
  reflow(change: () => void, dur = TIME.move, skip?: string) {
    const before = seats(this.root);
    this.stopMoves();
    change();
    const after = seats(this.root);
    const cards: HTMLElement[] = [];
    let edge = false;
    for (const [k, { el, r, h }] of after) {
      if (skip && el.closest(skip)) continue;
      const b = before.get(k);
      const card = el.matches(".numo-card");
      if (card && onScreen(r)) cards.push(el);
      if (!b || !(onScreen(b.r) || onScreen(r))) continue;
      let outer: Element | null | undefined = el;
      do outer = outer.parentElement?.closest(BLOCK);
      while (outer && !(before.has(keyOf(outer)) && after.has(keyOf(outer))));
      const [o0, o1] = outer ? [before.get(keyOf(outer))!.r, after.get(keyOf(outer))!.r] : [r, r];
      const dx = b.r.left - r.left - (o0.left - o1.left);
      const dy = b.r.top - r.top - (o0.top - o1.top);
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) this.moves.push(el.animate({ transform: [`translate(${dx}px, ${dy}px)`, "none"] }, { duration: dur, easing: GLIDE, fill: "both" }));
      if (card && Math.abs(b.h - h) > 1) {
        this.moveEdge(el, b.h - h, dur);
        edge = true;
      }
    }
    // 下緣帶著一塊頁面底色：後面的卡片各自成一層，才不會被蓋到
    if (edge) for (const el of cards) if (getComputedStyle(el).position === "static") this.style(el, { position: "relative" }, this.unmove);
    this.len = Math.max(this.len, dur);
    return before;
  }

  /**
   * 卡片高度變了 by（舊減新）：下緣從舊位置移到新位置，和其他東西同一個節奏；不逐格改高度。
   * 做法：放一條不透明的「下緣」（頁面底色＋卡片的下半截），用 transform 移到定位，播完拿掉。
   *   變高：蓋在新的內容上面，往下移時一列一列露出來
   *   變矮：墊在內容下面、卡片底色上面（放在卡片最前面），往上收
   */
  private moveEdge(card: HTMLElement, by: number, dur: number) {
    const r = card.getBoundingClientRect();
    const { corner, notch, shadow } = EDGE;
    const cap = card.matches(CHART) ? EDGE.cap : Math.min(EDGE.cap, parseFloat(getComputedStyle(card).paddingBottom) || EDGE.cap);
    // 不超出螢幕，免得頁面多出左右捲動
    const side = Math.max(0, Math.min(EDGE.side, r.left, document.documentElement.clientWidth - r.right));
    const grow = by < 0;
    const body = cap + Math.max(by, 0);
    const tail = shadow + Math.max(-by, 0);
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.dataset.edge = "";
    el.style.cssText = `position:absolute;left:${-side}px;right:${-side}px;bottom:${-tail}px;height:${body + tail}px;overflow:hidden;background:var(--background);pointer-events:none;${grow ? `z-index:10;clip-path:polygon(0 0, ${side + corner}px 0, ${side + corner}px ${notch}px, calc(100% - ${side + corner}px) ${notch}px, calc(100% - ${side + corner}px) 0, 100% 0, 100% 100%, 0 100%)` : ""}`;
    const lower = document.createElement("div");
    lower.className = "numo-card";
    lower.style.cssText = `position:absolute;left:${side}px;right:${side}px;bottom:${tail}px;height:${body + 100}px`;
    el.append(lower);
    this.style(card, { position: "relative" }, this.unmove);
    if (grow) card.append(el);
    else card.prepend(el);
    edges.set(card, lower);
    this.unmove.push(() => {
      el.remove();
      edges.delete(card);
    });
    this.moves.push(el.animate({ transform: [`translateY(${by}px)`, "none"] }, { duration: dur, easing: GLIDE, fill: "both" }));
  }
}

/** 排在後面的 */
let queue: { kind: unknown; run: (was: Scene | null) => void }[] = [];
function next() {
  while (!now && queue.length) queue.shift()!.run(null);
}

/**
 * 做一個操作。run 拿到的 was 是同一種、還沒走完的那一次：先記下畫面現在的樣子，再收掉它、從那裡接下去。
 * 前面還有別種操作在走就排隊；同一種排了好幾次只留最後一次。
 */
export function perform(kind: unknown, run: (was: Scene | null) => void) {
  if (now && (queue.length || now.kind !== kind)) queue = [...queue.filter((j) => j.kind !== kind), { kind, run }];
  else run(now);
}
/** 開始演 */
export const begin = (kind: unknown, root: ParentNode) => (now = new Scene(kind, root));
/** 正在演的是不是這一種 */
export const playing = (kind: unknown) => (now?.kind === kind ? now : null);
