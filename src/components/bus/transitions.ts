// 頁內切換、展開這些「操作後的過渡」。換頁在 stage.ts，公車本身的三態動畫在 timeline.ts、tuning.ts。
//
// 元素之間的關係決定怎麼動（共用的做法都在 scene.ts）：
//   前後都在的     從舊位置移到新位置（只用 transform），不淡出淡入
//   只在新畫面的   淡入
//   只在舊畫面的   先淡出再換掉，不會突然不見；不複製殘影
//
// 效能規則
//   只動 transform 與 opacity，交給合成器，不逐格重排、重繪。版面只在切換的那一刻算一次。
//   只處理畫面上看得到的元素。播完不留圖層、監聽或計時器。
//   系統開了「減少動態效果」：全部直接切換。
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./motion";
import { CHART, all, begin, onScreen, opacityOf, page, perform, playing, shown, when } from "./scene";
import { MOTION } from "./moves";
import { GLIDE, SPRING, TIME } from "./time";

// ── 整批換掉的內容：平日假日、語言、介紹頁 ──

type Exchange = {
  /** 會換掉的東西，換之前、換之後各問一次 */
  what: (root: ParentNode) => HTMLElement[];
  leave: number;
  dur: number;
  fade: number;
  /** 整塊換新的：不跟著版面移，從 from 移進來 */
  fresh?: string;
  from?: string;
  /** 預設是使用者正在操作的那一頁；換語言是整個畫面 */
  root?: ParentNode;
};
/**
 * 舊的原地淡出（leave），換好，新的淡入（fade）；因此移動的東西同時移到新位置。
 * change 是 null：換到一半又按回原本的，從目前的濃淡淡回來。
 */
function exchange(kind: string, change: (() => void) | null, { what, leave, dur, fade, fresh, from, root = page() }: Exchange) {
  if (prefersReducedMotion()) return change ? flushSync(change) : undefined;
  perform(kind, (was) => {
    if (!change && !was?.change) return;
    const seen = what(root).map((el) => [el, opacityOf(el)] as const);
    // 舊的還在退場，要退的也一樣：把要換上的改掉就好，不重來
    if (was?.change && change && seen.every(([, o]) => o < 1)) return void (was.change = change);
    const s = begin(kind, root);
    if (was) s.reflow(() => was.end());
    if (!change) {
      for (const [el, o] of seen) s.appear(el, fade, { from: o });
      return s.close();
    }
    s.change = change;
    const out = seen.map(([el, o]) => s.play(el, [{ opacity: o }, { opacity: 0 }], { duration: leave, easing: "ease-in", fill: "both" }));
    s.join = (els) => {
      for (const el of els) {
        const a = s.play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: leave, easing: "ease-in", fill: "both" });
        a.currentTime = out[0]?.currentTime ?? 0;
        out.push(a);
        seen.push([el, 1]);
      }
    };
    s.after(leave, () => {
      const swap = s.change!;
      s.change = s.join = undefined;
      s.reflow(() => flushSync(swap), dur - leave, fresh);
      for (const a of out) a.cancel();
      // 換之前退場的（內容可能換成沒有字的）、換之後才出現的，都從透明進來
      for (const el of new Set([...seen.map(([el]) => el).filter((el) => el.isConnected), ...what(root)])) {
        s.appear(el, fade);
        if (from && el.matches(fresh!)) s.play(el, [{ transform: from }, { transform: "none" }], { duration: dur - leave, easing: GLIDE });
      }
      s.close();
    });
  });
}

/** 平日、假日。選取塊先走（由呼叫的人立刻換），舊的退完才換內容，新的在選取塊快到時進場。會換掉的標 data-day */
export function switchDay(change: (() => void) | null) {
  exchange("day", change, { ...MOTION.day, what: (root) => all("[data-day]", root).filter((el) => onScreen(el.getBoundingClientRect())), from: `translateY(${MOTION.day.rise}px)`, fresh: "[data-day]" });
}

/** 介紹頁換卡。end：換到最後一張，下面的按鈕也不一樣 */
export function guideStep(change: () => void, end: boolean) {
  exchange("guide", change, { ...MOTION.guide, what: (root) => all(end ? "[data-guide-card], [data-guide-end]" : "[data-guide-card]", root), from: `translateX(${MOTION.guide.shift}px)`, fresh: "[data-guide-card]" });
}

// ── 換語言 ──

/** 正在換成另一種語言：數字本身沒變，不滾 */
let translating = false;
/** 只是換語言：整頁的字由 switchLang 一起換，各自的換字動畫不要再演一次 */
export const isTranslating = () => translating;
/** 會變的字換上時從下面滾上來（倒數的數字、語言按鈕） */
export function rollIn(el: Element) {
  if (translating || prefersReducedMotion()) return;
  el.animate({ opacity: [0, 1], transform: ["translateY(0.5em)", "none"] }, { duration: TIME.fade, easing: "ease-out" });
}

/** 整塊一起換的：字的長短會帶著旁邊的圖示、時刻移動，分開換會跳一下 */
const WHOLE = '[data-lang], dl, [data-swap="name"]';
/** 畫面上會跟著語言換的字，各取最外層的那一個元素。沒有字母、中文的（時刻、路線號碼）不動 */
function words(root: Node = document.body): HTMLElement[] {
  const found = new Set<HTMLElement>();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    let el = walk.currentNode.parentElement!;
    if (!/[A-Za-z\u4e00-\u9fff]/.test(walk.currentNode.nodeValue!) || el.closest(".sr-only, [data-lang-face]")) continue;
    // 句子裡的一小段（不拆行的詞、單位）跟著整句
    while (getComputedStyle(el).display === "inline" && el.parentElement) el = el.parentElement;
    el = el.closest<HTMLElement>(WHOLE) ?? el;
    if (!found.has(el) && shown(el) && onScreen(el.getBoundingClientRect())) found.add(el);
  }
  for (const el of found) for (let p = el.parentElement; p; p = p.parentElement) if (found.has(p)) found.delete(el);
  return [...found];
}

/**
 * 換語言。畫面還是同一個，所以只有字換；路線、站點、車、卡片都留在原地，
 * 字變長變短而移動的卡片、路線軸用移的，卡片下緣一起走。
 */
export function switchLang(change: (() => void) | null) {
  const swap = change && (() => {
    translating = true;
    flushSync(change);
    translating = false;
    // 狀態膠囊自己也會做一次換字，這裡統一由淡入帶
    for (const a of document.getAnimations()) if (a instanceof CSSAnimation && a.animationName.startsWith("swap-")) a.finish();
  });
  exchange("lang", swap, { ...MOTION.lang, what: () => words(), root: document });
}

/** 換頁時新的一頁剛放進來，而舊的字正在淡出：新的這一頁一起，不然換字的那一刻它會突然變 */
export function joinLang(el: HTMLElement) {
  playing("lang")?.join?.(words(el));
}

// ── 展開更早的班次 ──

/**
 * 下方讓出位置，讓到哪一列，那一列才淡入；收起是同一段倒著走，走到一半可以隨時反過來。
 * 回傳 true 表示已經接手，瀏覽器不要自己開合。
 */
export function toggleFold(summary: HTMLElement): boolean {
  const box = summary.closest("details");
  const body = summary.nextElementSibling;
  if (!box || !body || prefersReducedMotion()) return false;
  const root = page();
  perform(box, (was) => {
    // 正在收起的標 data-shut：箭頭立刻轉，內容等走完才真的收
    const flip = () => box.toggleAttribute("data-shut");
    if (was) {
      flip();
      return was.reverse();
    }
    const opening = !box.open;
    const s = begin(box, root);
    // 版面從頭到尾都是展開的樣子。收起時先量收起來的樣子再打開；頁面因此變短、捲動位置被夾住的話，那一段也算在移動裡
    const y = scrollY;
    box.open = false;
    s.reflow(() => {
      box.open = true;
      if (!opening) scrollTo(0, y);
    });
    const { dur, fade } = MOTION.fold;
    const area = body.getBoundingClientRect();
    for (const c of body.children) {
      const r = c.getBoundingClientRect();
      const delay = dur * when((r.top + r.height / 2 - area.top) / area.height);
      const time = Math.max(fade / 2, Math.min(fade, dur - delay));
      // 每一列都補到一樣長，倒著走時才不會提早開始
      s.play(c, [{ opacity: 0 }, { opacity: 1 }], { duration: time, delay, endDelay: dur - delay - time, easing: "ease-out", fill: "both" });
    }
    s.close(() => {
      if (box.hasAttribute("data-shut")) box.open = false;
      box.removeAttribute("data-shut");
    });
    if (!opening) {
      flip();
      s.reverse();
    }
  });
  return true;
}

// ── 去程、返程 ──

const chart = (root: ParentNode) => all(CHART, root)[0];

/** 路線圖上的一個零件現在看起來的樣子。位置相對卡片頂端：頁面變短、捲動位置被夾住時也不受影響 */
type Part = { el: HTMLElement; /** 站點（狀態）、分隔線：兩邊同一個位置的當成同一個 */ mark?: string; x: number; y: number; h: number; o: number; shift: number; tint: number; bits: number[] };
const PART = "[data-track], [data-node], [data-swap], [data-badge], .numo-divider";
function parts(card: HTMLElement, top: number, left: number): Part[] {
  return all(PART, card).map((el) => {
    const r = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    const o = css.visibility === "hidden" ? 0 : Number(css.opacity);
    return {
      el,
      mark: el.matches(".numo-divider") ? "" : el.dataset.node,
      x: r.left - left,
      y: r.top - top,
      h: r.height,
      o,
      shift: css.transform === "none" ? 0 : new DOMMatrix(css.transform).e,
      // 站點上那層「下一站」的淡藍
      tint: el.dataset.node !== undefined && el.lastElementChild ? opacityOf(el.lastElementChild) : 0,
      bits: el.dataset.swap === "car" ? [...el.children].map((c) => o * opacityOf(c)) : [],
    };
  });
}
const isHere = (p: Part) => !!p.el.querySelector("[data-here]");
const isNode = (p: Part) => p.mark !== undefined;
const isTrack = (p: Part) => p.el.dataset.track !== undefined;
const isBadge = (p: Part) => p.el.dataset.badge !== undefined;
const isCar = (p: Part) => p.el.dataset.swap === "car";
const twin = (list: Part[], p: Part) => list.find((q) => isNode(q) && Math.abs(q.x - p.x) < 1 && Math.abs(q.y - p.y) < 1);
const shiftOf = (el: Element) => new DOMMatrix(getComputedStyle(el).transform).e;

/**
 * 換方向。去程、返程是兩張一直都在的卡片，舊的先留著，蓋在新的上面退場：
 *   一直都在的（選取塊、路線軸、你所在的站、卡片下緣、下面的區塊）從頭移到尾
 *   只有舊的才有的（站名、車、多出來的站點）退場，新的在選取塊快到時進場
 * 每一個零件都從「現在看到的位置與濃淡」開始，所以走到一半可以一直換來換去。
 */
export function switchDir(change: () => void, forward: boolean) {
  if (prefersReducedMotion()) return flushSync(change);
  const root = page(); // 排隊等的時候可能已經換到別頁
  perform("dir", (was) => {
    const old = chart(root);
    if (!old) return flushSync(change);
    const { dur, shift, leave, enter, fade, tint } = MOTION.dir;
    const way = forward ? 1 : -1;
    const thumb = all("[data-thumb]", root)[0];

    // 1. 記下現在看到的樣子。上一次還沒走完時，正在退場的那一張也算
    const box = old.getBoundingClientRect();
    const from = parts(old, box.top, box.left);
    const back = root.querySelector<HTMLElement>("[data-out] > .numo-card");
    const seen = new Map([...from, ...(back ? parts(back, box.top, box.left) : [])].map((p) => [p.el, p]));
    const thumbAt = thumb && shiftOf(thumb);

    // 2. 換過去。舊的那一張只留站名、車、只有它才有的站點，其他都由新的接手
    const s = begin("dir", root);
    const group = old.parentElement!;
    const before = s.reflow(() => {
      was?.end();
      group.dataset.out = "";
      group.inert = true;
      s.style(group, { display: "block!important", position: "absolute", inset: "0 0 auto", "z-index": "15", "pointer-events": "none", visibility: "hidden" });
      s.later(() => {
        delete group.dataset.out;
        group.inert = false;
      });
      flushSync(change);
    });
    const card = chart(root);
    if (!card || card === old) return s.end();
    // 原本藏著的那一張顯示時，狀態膠囊會各自再浮現一次；這裡統一由下面的節奏帶
    for (const a of card.getAnimations({ subtree: true })) if (a instanceof CSSTransition) a.finish();
    const at = card.getBoundingClientRect();
    const to = parts(card, at.top, at.left);
    const [h0, h1] = [before.get("chart")!.h, card.offsetHeight];

    // 3. 一直都在的：選取塊、路線軸、你所在的站，從頭移到尾
    const slide = (el: Element, start: string, end = "none") => s.play(el, [{ transform: start }, { transform: end }], { duration: dur, easing: GLIDE });
    if (thumb) slide(thumb, `translateX(${thumbAt}px)`, `translateX(${shiftOf(thumb)}px)`);
    const tracks = from.filter(isTrack);
    to.filter(isTrack).forEach((n, k) => {
      const o = tracks[k];
      if (!o || (Math.abs(o.y - n.y) < 0.5 && Math.abs(o.h - n.h) < 0.5)) return;
      slide(n.el, `translateY(${o.y - n.y}px) scaleY(${o.h / n.h})`);
    });
    const hereWas = from.find(isHere);
    const here = hereWas && to.find(isHere);
    if (here) {
      // 蓋在正在退場的站名上面走過去
      s.style(here.el, { "z-index": "20" });
      slide(here.el, `translateY(${hereWas.y - here.y}px)`);
    }

    // 圓牌的位置、數字都一樣，只有「這個方向有沒有車」的顏色不同：舊的疊在上面淡掉，和切換器的字同時換色
    const badges = to.filter(isBadge);
    from.filter(isBadge).forEach((p, k) => {
      const n = badges[k];
      if (!n || n.el.className === p.el.className) return;
      s.style(p.el, { visibility: "visible" });
      s.play(p.el, [{ opacity: 1 - (seen.get(n.el)?.o ?? 0) }, { opacity: 0 }], { delay: dur * tint.delay, duration: dur * tint.dur, fill: "both" });
    });

    // 4. 舊的退場。已經退到一半的，剩下的也依比例快一點退完，不和新的疊太久
    const gone = (o: number) => ({ duration: dur * leave * Math.max(0.4, o), easing: "ease-in", fill: "both" }) as const;
    for (const p of from) {
      if (isTrack(p) || isBadge(p) || p.o === 0 || (here && isHere(p)) || (isNode(p) && twin(to, p))) continue;
      s.style(p.el, { visibility: "visible" });
      if (isCar(p)) {
        // 車的藍線在站點下面、藍點在站點上面：要逐件淡出，整台一起淡出會改變前後順序
        [...p.el.children].forEach((c, i) => s.play(c, [{ opacity: p.bits[i] }, { opacity: 0 }], gone(p.bits[i])));
        continue;
      }
      if (!isNode(p)) s.play(p.el, [{ transform: `translateX(${p.shift}px)` }, { transform: `translateX(${-way * shift}px)` }], gone(p.o));
      // 卡片往上收時，被下緣追上之前就要退完
      const caught = h0 > h1 && p.y + p.h > h1 ? Math.max(80, dur * when((h0 - p.y - p.h) / (h0 - h1))) : Infinity;
      s.play(p.el, [{ opacity: p.o }, { opacity: 0 }], { ...gone(p.o), duration: Math.min(gone(p.o).duration, caught) });
    }

    // 5. 新的進場。舊的越淡，新的越早來（走到一半又換回來時，舊的已經快退完了）；卡片往下展開才露出來的站，等下緣走過那一列
    const left = Math.max(0, ...from.filter((p) => p.el.dataset.swap && !isCar(p)).map((p) => p.o));
    const come = (el: Element, start: number, bottom: number, live = false) => {
      const lip = h1 > h0 && bottom + 6 > h0 ? when(Math.min(1, (bottom + 6 - h0) / (h1 - h0))) : 0;
      const delay = dur * Math.max(enter * left, lip);
      const o = { delay, duration: Math.max(dur * 0.25, Math.min(dur * fade, dur - delay)) };
      s.appear(el, o.duration, { from: start, delay, live });
      return o;
    };
    for (const n of to) {
      if (isTrack(n) || isBadge(n) || n === here) continue;
      const mine = seen.get(n.el);
      const bottom = n.y + n.h;
      if (isCar(n)) [...n.el.children].forEach((c, i) => come(c, mine?.bits[i] ?? 0, 0, true));
      else if (isNode(n)) {
        // 站點本來就在，只有「下一站」的淡藍會變：褪掉的跟著舊的站名，亮起的跟著新的
        const o = twin(from, n);
        const start = Math.max(mine?.o ?? 0, o?.o ?? 0);
        const pale = o && o.o >= (mine?.o ?? 0) ? o.tint : (mine?.tint ?? n.tint);
        if (start < 1) come(n.el, start, bottom);
        const tone = n.el.lastElementChild;
        if (!tone) continue;
        if (pale - n.tint > 0.01) s.play(tone, [{ opacity: pale }, { opacity: n.tint }], gone(pale));
        else if (n.tint - pale > 0.01) come(tone, pale, bottom, true);
      } else {
        const o = come(n.el, mine?.o ?? 0, bottom);
        s.style(n.el, { "z-index": "11" });
        s.play(n.el, [{ transform: `translateX(${mine?.o ? mine.shift : way * shift}px)` }, { transform: "none" }], { ...o, easing: "ease-out" });
      }
    }
    s.close();
  });
}

/**
 * 定位決定方向的那一刻：站名、站點、車、選取塊第一次出現，淡入（路線軸由 intro 畫）；
 * 站數可能和預留的位置不同，下面的區塊與卡片下緣用移的，不跳動
 */
export function settleDir(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  perform("settle", () => {
    const { dur, fade } = MOTION.settle;
    const s = begin("settle", document.querySelector('[data-layer="home"]') ?? document);
    s.reflow(() => flushSync(change), dur);
    const card = chart(s.root);
    for (const el of card ? [...all("[data-thumb]", s.root), ...all("[data-node], [data-swap]", card)] : [])
      if (el.dataset.swap === "car") for (const e of el.children) s.appear(e, fade, { live: true });
      else s.appear(el, fade);
    s.close();
  });
}

// ── 打開網站的進場 ──

export function intro() {
  if (prefersReducedMotion()) return;
  all("[data-track]").forEach((t, k) => {
    t.animate({ transform: ["scaleY(0)", "none"] }, { duration: MOTION.intro.dur, delay: k * MOTION.intro.routes, easing: GLIDE, fill: "backwards" });
  });
}

// ── 離你最近的站 ──

/** 定位比畫面晚到時才播；和畫面一起出現的不用 */
export function markHere() {
  if (prefersReducedMotion()) return;
  const { dur, fade, drop } = MOTION.here;
  for (const pill of all("[data-here]")) {
    pill.animate({ opacity: [0, 1] }, { duration: fade, easing: "ease-out" });
    pill.animate({ transform: ["scale(.85)", "none"] }, { duration: dur, easing: SPRING });
    pill.nextElementSibling?.animate({ transform: [`translateY(${-drop}px)`, "none"] }, { duration: dur, easing: SPRING });
  }
}

// ── 按下去的回饋 ──

export const PRESSABLE = 'a[href],button,[role="radio"],summary';
const held = new Map<HTMLElement, Animation>();
/** 縮放用 scale 屬性，位移用 transform：同一個元素正在移動時被按下，兩個動畫不會互相蓋掉 */
export function pressDown(el: HTMLElement) {
  if (prefersReducedMotion() || held.has(el)) return;
  // 整列寬的元素縮放幅度減半，不然兩端會移動太多
  const s = el.offsetWidth > 200 ? (1 + MOTION.press.scale) / 2 : MOTION.press.scale;
  const o = { duration: MOTION.press.down, easing: "ease-out", fill: "forwards" as const };
  held.set(el, el.animate({ scale: [getComputedStyle(el).scale, String(s)] }, o));
  const arrow = el.querySelector<HTMLElement>(":scope > img:last-child");
  if (arrow) held.set(arrow, arrow.animate({ translate: [getComputedStyle(arrow).translate, `${MOTION.press.nudge}px`] }, o));
}
export function pressUp() {
  for (const [el, a] of held) {
    const { scale, translate } = getComputedStyle(el);
    a.cancel();
    if (el.isConnected) el.animate({ scale: [scale, "none"], translate: [translate, "none"] }, { duration: MOTION.press.up, easing: SPRING });
  }
  held.clear();
}
