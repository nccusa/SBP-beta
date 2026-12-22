// 換頁、切換、展開這些「操作後的過渡」（2026-12-22 Sami 在試驗台看過後選定的 9 項，參數見 MOTION）。
// 公車本身的三態動畫不在這裡（timeline.ts、tuning.ts）。
//
// 共同規則
//   第一格＝原本的樣子，最後一格＝靜止時的樣子，播完把自己加的東西拿乾淨。
//   隨時可以打斷：換目標時從頭接手，不鎖住操作。
//   系統開了「減少動態效果」：全部直接切換，不播。
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./motion";

const IOS = "cubic-bezier(.32,.72,0,1)";
const IN_OUT = "cubic-bezier(.45,0,.55,1)";
const SPRING = "cubic-bezier(.34,1.35,.64,1)";
/** 透明度不用會超過 1 的曲線 */
const FADE_EASE = "cubic-bezier(.3,0,.4,1)";

/** 時間是 ms，距離是 px */
export const MOTION = {
  /** 進出路線頁：標題從列表移到頁首，內容位移 dist */
  nav: { dur: 420, dist: 20, ease: IOS },
  /** 按下去：縮小到 scale，放開彈回；路線列的箭頭前移 nudge */
  press: { scale: 0.95, down: 90, up: 320, nudge: 4, ease: SPRING },
  /** 倒數數字：變動的那一位滾動，dist 是字高的倍數 */
  count: { dur: 380, dist: 0.7, ease: IOS },
  /** 展開更早的班次：stagger 是每列間隔 */
  fold: { dur: 340, stagger: 28, ease: IOS },
  /** 切換平日、假日 */
  day: { dur: 420, ease: IOS },
  /** 切換去程、返程：dist 不能超過卡片內距 16，否則膠囊會滑出卡片 */
  dir: { dur: 340, dist: 12, ease: IOS },
  /** 打開網站的進場：每站間隔 stagger、每條路線間隔 routes，全部約 0.7 秒 */
  intro: { dur: 320, stagger: 24, routes: 40, ease: IOS },
  /** 介紹頁換卡 */
  guide: { dur: 420, dist: 48, ease: IOS },
  /** 標出離你最近的站：箭頭落下 drop */
  here: { dur: 460, drop: 14, ease: SPRING },
};

const shown = (el: Element) => el.getClientRects().length > 0;
const all = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)].filter(shown);

// ── View Transitions ──

type VT = { finished: Promise<void>; skipTransition: () => void };
const startVT = (cb: () => void): VT | null => {
  const d = document as Document & { startViewTransition?: (cb: () => void) => VT & { ready: Promise<void> } };
  if (!d.startViewTransition) {
    cb();
    return null;
  }
  const t = d.startViewTransition(cb);
  // 被下一次切換打斷時會 reject，不是錯誤
  t.ready.catch(() => {});
  return t;
};
const vtStyle = document.createElement("style");
function vtCss(css: string) {
  if (!vtStyle.isConnected) document.head.append(vtStyle);
  // 底色墊在最下面，位移時不會露出白底；播放中照樣可以點
  vtStyle.textContent = `::view-transition{background:var(--background);pointer-events:none}${css}`;
}
let vtSeq = 0;
/** 播一次；clean 在播完、而且沒有被更新的一次取代時才清 */
function runVT(css: string, before: () => void, change: () => void, clean: () => void) {
  const me = ++vtSeq;
  vtCss(css);
  before();
  const t = startVT(change);
  if (!t) return clean();
  t.finished.catch(() => {}).then(() => {
    if (me !== vtSeq) return;
    clean();
    vtStyle.textContent = "";
  });
}

const named: HTMLElement[] = [];
function name(el: HTMLElement | null | undefined, n: string) {
  if (!el) return;
  el.style.setProperty("view-transition-name", n);
  named.push(el);
}
function unname() {
  for (const el of named.splice(0)) el.style.removeProperty("view-transition-name");
}

// ── 進出路線頁 ──

const rowTitle = (hash: string) => all(`ul.numo-card a[href="#${hash}"] span.text-xl`)[0];
const inView = (el?: HTMLElement) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight;
};

/** 最後按下的元素 */
let pressed: HTMLElement | null = null;
export function navigate(from: string, to: string, change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  const back = to === "";
  const d = MOTION.nav.dur;
  const e = MOTION.nav.ease;
  const dist = MOTION.nav.dist * (back ? -1 : 1);
  const css = `@keyframes vt-out{to{opacity:0}}@keyframes vt-in{from{opacity:0}}@keyframes vt-up{from{transform:translateY(${dist}px)}}
::view-transition-old(root){animation:vt-out ${d * 0.6}ms ${FADE_EASE} both}
::view-transition-new(root){animation:vt-in ${d * 0.75}ms ${d * 0.1}ms ${FADE_EASE} both,vt-up ${d}ms ${e} both}
::view-transition-group(page-title){animation-duration:${d}ms;animation-timing-function:${e};z-index:2}
::view-transition-old(page-title),::view-transition-new(page-title){height:100%;width:100%;animation-duration:${d * 0.6}ms}`;
  // 標題的外框要剛好包住字，才不會在縮放時被拉寬
  const h1 = () => all("header h1")[0];
  const hug = (el?: HTMLElement) => el && ((el.style.flex = "none"), (el.style.width = "fit-content"), (el.style.marginInlineEnd = "auto"));
  let head: HTMLElement | undefined;
  runVT(
    css,
    () => {
      unname();
      if (back) {
        head = h1();
        hug(head);
        name(head, "page-title");
      } else {
        const t = rowTitle(to);
        // 只有按的就是那一列時標題才移過去；從圓牌、側邊欄進來只淡入
        if (inView(t) && pressed?.contains(t)) name(t, "page-title");
      }
    },
    () => {
      const morph = named.length > 0;
      unname();
      flushSync(change);
      if (!morph) return;
      if (back) {
        const t = rowTitle(from);
        if (inView(t)) name(t, "page-title");
      } else {
        head = h1();
        hug(head);
        name(head, "page-title");
      }
    },
    () => {
      unname();
      if (head) {
        head.style.flex = "";
        head.style.width = "";
        head.style.marginInlineEnd = "";
      }
    },
  );
}

/** 介紹頁結束、進首頁 */
export function leaveGuide(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  const d = MOTION.guide.dur;
  runVT(
    `@keyframes vt-out{to{opacity:0}}@keyframes vt-in{from{opacity:0}}::view-transition-old(root){animation:vt-out ${d * 0.6}ms ${FADE_EASE} both}::view-transition-new(root){animation:vt-in ${d}ms ${d * 0.2}ms ${FADE_EASE} both}`,
    unname,
    () => flushSync(change),
    unname,
  );
}

// ── 平日、假日 ──

export function switchDay(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  const d = MOTION.day.dur;
  const e = MOTION.day.ease;
  // 同一張卡片前後用同一個名字（路線卡用標題文字認，平日與假日的 id 不同）
  const tag = () => {
    unname();
    all("main .numo-card").forEach((c, i) => {
      const t = c.querySelector("h2,h3")?.textContent?.trim() ?? `x${i}`;
      const key = [...t].map((ch) => ch.codePointAt(0)!.toString(36)).join("");
      name(c, `vt-${key}`);
    });
  };
  runVT(
    `:root{view-transition-name:none}::view-transition{background:none}
@keyframes vt-gone{to{opacity:0;transform:scale(.97)}}@keyframes vt-come{from{opacity:0;transform:scale(.97)}}
::view-transition-group(*){animation-duration:${d}ms;animation-timing-function:${e}}
::view-transition-old(*),::view-transition-new(*){animation-duration:${d * 0.45}ms;animation-timing-function:${FADE_EASE}}
::view-transition-old(*):only-child{animation:vt-gone ${d * 0.5}ms ${FADE_EASE} both}
::view-transition-new(*):only-child{animation:vt-come ${d * 0.6}ms ${d * 0.4}ms ${FADE_EASE} both}`,
    tag,
    () => {
      flushSync(change);
      tag();
    },
    unname,
  );
}

// ── 按下去的回饋 ──

export const PRESSABLE = 'a[href],button,[role="radio"],summary';
const held = new Map<HTMLElement, Animation[]>();
const spec = (el: HTMLElement) => {
  const s = MOTION.press.scale;
  // 整列寬的元素縮放幅度減半，不然兩端會移動太多
  return el.offsetWidth > 200 ? 1 - (1 - s) / 2 : s;
};
export function pressDown(el: HTMLElement) {
  pressed = el;
  if (prefersReducedMotion() || held.has(el)) return;
  // 切換器只縮字，選取塊不動
  const o = { duration: MOTION.press.down, easing: "ease-out", fill: "forwards" as const };
  const list = [el.animate({ transform: `scale(${spec(el)})` }, o)];
  const arrow = el.querySelector<HTMLElement>(":scope > img:last-child");
  if (arrow) list.push(arrow.animate({ transform: `translateX(${MOTION.press.nudge}px)` }, o));
  held.set(el, list);
}
export function pressUp() {
  for (const [el, list] of held) {
    held.delete(el);
    for (const a of list) {
      const t = (a.effect as KeyframeEffect).target as HTMLElement;
      const from = getComputedStyle(t).transform;
      a.cancel();
      t.animate([{ transform: from }, { transform: "none" }], { duration: MOTION.press.up, easing: MOTION.press.ease });
    }
  }
}

// ── 倒數數字 ──

type Glyph = { ch: string; x: number; y: number; w: number; h: number; css: string };
function glyphs(el: HTMLElement): Glyph[] {
  const out: Glyph[] = [];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    const s = getComputedStyle(n.parentElement!);
    const css = `font:${s.font};color:${s.color};letter-spacing:${s.letterSpacing};font-variant-numeric:${s.fontVariantNumeric}`;
    for (let i = 0; i < n.data.length; i++) {
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      const b = r.getBoundingClientRect();
      if (b.width) out.push({ ch: n.data[i], x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height, css });
    }
  }
  return out;
}
const counters = () => all(".tnum").filter((el) => !el.closest(".sr-only,.swap-out,li .flex-wrap") && !el.querySelector(".tnum") && /\d/.test(el.textContent ?? "") && inView(el));

/** 正在滾動的：下一次更新前先收掉，否則會量到透明的字 */
const rolling = new Set<() => void>();
/** 時間往前走時的數字：只滾有變的那幾位 */
export function countTo(change: () => void) {
  if (prefersReducedMotion()) return flushSync(change);
  for (const stop of rolling) stop();
  const old = new Map(counters().map((el) => [el, { text: el.textContent, g: glyphs(el) }]));
  flushSync(change);
  const d = MOTION.count.dur;
  const e = MOTION.count.ease;
  for (const [el, o] of old) {
    if (!el.isConnected || el.textContent === o.text || !shown(el)) continue;
    const g = glyphs(el);
    const layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:30";
    const put = (x: Glyph) => {
      const s = document.createElement("span");
      s.textContent = x.ch;
      s.style.cssText = `${x.css};position:absolute;white-space:pre;left:${x.x}px;top:${x.y}px;line-height:${x.h}px;height:${x.h}px`;
      layer.append(s);
      return s;
    };
    // 從右邊對齊：10 → 9 時個位對個位；單位字不參與比對位置
    const digits = (a: Glyph[]) => a.filter((x) => /\d/.test(x.ch));
    const [od, nd] = [digits(o.g), digits(g)];
    const rest = (a: Glyph[]) => a.filter((x) => !/\d/.test(x.ch));
    const [or, nr] = [rest(o.g), rest(g)];
    // 說法整句換掉（「1 分後」→「即將發車」）就只交叉淡化
    const sameUnit = or.map((x) => x.ch).join("") === nr.map((x) => x.ch).join("");
    const opt = { duration: d, easing: e, fill: "both" as const };
    const fadeOpt = { duration: d * 0.6, easing: FADE_EASE, fill: "both" as const };
    const outs = (x: Glyph) => {
      const s = put(x);
      if (sameUnit) s.animate({ transform: ["none", `translateY(${-x.h * MOTION.count.dist}px)`] }, opt);
      s.animate({ opacity: [1, 0] }, fadeOpt);
    };
    const ins = (x: Glyph) => {
      const s = put(x);
      if (sameUnit) s.animate({ transform: [`translateY(${x.h * MOTION.count.dist}px)`, "none"] }, opt);
      s.animate({ opacity: [0, 1] }, { ...fadeOpt, delay: d * 0.15 });
    };
    const keep = (a: Glyph, b: Glyph) => {
      const s = put(b);
      if (Math.abs(a.x - b.x) > 0.3) s.animate({ transform: [`translateX(${a.x - b.x}px)`, "none"] }, opt);
    };
    if (sameUnit) {
      nr.forEach((x, i) => keep(or[i], x));
      const n = Math.max(od.length, nd.length);
      for (let i = 1; i <= n; i++) {
        const [a, b] = [od[od.length - i], nd[nd.length - i]];
        if (a && b && a.ch === b.ch) keep(a, b);
        else {
          if (a) outs(a);
          if (b) ins(b);
        }
      }
    } else {
      o.g.forEach(outs);
      g.forEach(ins);
    }
    document.body.append(layer);
    // 播放期間原本的字先透明，位置和疊上去的完全相同，播完直接交還
    const hide = el.animate({ color: ["transparent", "transparent"] }, { duration: d * 1.02 });
    const kids = [...el.querySelectorAll<HTMLElement>("*")].map((k) => k.animate({ color: ["transparent", "transparent"] }, { duration: d * 1.02 }));
    const done = () => {
      rolling.delete(done);
      layer.remove();
      hide.cancel();
      kids.forEach((k) => k.cancel());
    };
    rolling.add(done);
    hide.onfinish = done;
  }
}

// ── 展開更早的班次 ──

const folding = new WeakMap<HTMLDetailsElement, { open: boolean; a: Animation }>();
/** 回傳 true 表示已經接手，瀏覽器不要自己開合 */
export function toggleFold(summary: HTMLElement): boolean {
  const box = summary.closest("details");
  const body = summary.nextElementSibling as HTMLElement | null;
  if (!box || !body || prefersReducedMotion()) return false;
  const run = folding.get(box);
  const opening = run ? !run.open : !box.open;
  const d = MOTION.fold.dur;
  const e = MOTION.fold.ease;
  // 播到一半再按：從目前的高度往回走
  const from = run ? body.getBoundingClientRect().height : opening ? 0 : body.offsetHeight;
  const fromM = run ? getComputedStyle(body).marginTop : opening ? "0px" : getComputedStyle(body).marginTop;
  run?.a.cancel();
  if (opening) box.open = true;
  const full = body.offsetHeight;
  const m = getComputedStyle(body).marginTop;
  // 只切上下，左右留空間給膠囊的陰影
  body.style.clipPath = "inset(-4px -24px 0 -24px)";
  // 列距固定在自然高度，壓縮的是外框，內容不會被擠扁
  body.style.alignContent = "start";
  const a = body.animate(
    [
      { height: `${from}px`, marginTop: fromM },
      { height: `${opening ? full : 0}px`, marginTop: opening ? m : "0px" },
    ],
    { duration: d, easing: e, fill: "both" },
  );
  folding.set(box, { open: opening, a });
  if (opening && !run) {
    [...body.children].forEach((c, i) =>
      c.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: d * 0.8, delay: i * MOTION.fold.stagger, easing: "ease-out", fill: "backwards" }),
    );
  }
  a.onfinish = () => {
    if (!opening) box.open = false;
    a.cancel();
    body.style.clipPath = "";
    body.style.alignContent = "";
    folding.delete(box);
  };
  return true;
}

// ── 去程、返程 ──

/** 複製一份當作離場的舊畫面；SVG 的 id 要換掉，不然會指到隱藏的那一份 */
let ghostSeq = 0;
function ghost(el: HTMLElement): HTMLElement {
  const g = el.cloneNode(true) as HTMLElement;
  const suf = `g${++ghostSeq}`;
  const ids = [...g.querySelectorAll("[id]")].map((x) => x.id);
  for (const x of g.querySelectorAll("*")) {
    if (x.id) x.id += suf;
    for (const at of x.attributes) {
      const m = /^url\(["']?#([^"')]+)["']?\)$/.exec(at.value);
      if (m && ids.includes(m[1])) x.setAttribute(at.name, `url(#${m[1]}${suf})`);
    }
  }
  g.setAttribute("aria-hidden", "true");
  g.inert = true;
  return g;
}

const page = () => all('main [role="group"] > .numo-card')[0];
export function switchDir(change: () => void, forward: boolean) {
  const card = page();
  if (prefersReducedMotion() || !card) return flushSync(change);
  const h0 = card.offsetHeight;
  const olds = [...card.children].filter((c) => !c.hasAttribute("data-ghost")).map((c) => {
    const el = c as HTMLElement;
    const g = ghost(el);
    g.dataset.ghost = "";
    g.style.position = "absolute";
    g.style.left = `${el.getBoundingClientRect().left - card.getBoundingClientRect().left}px`;
    g.style.width = `${el.offsetWidth}px`;
    g.style.top = `${el.getBoundingClientRect().top - card.getBoundingClientRect().top}px`;
    g.style.margin = "0";
    return g;
  });
  card.querySelectorAll(":scope > [data-ghost]").forEach((x) => x.remove());
  flushSync(change);
  const next = page();
  if (!next || next === card) return;
  const d = MOTION.dir.dur;
  const e = MOTION.dir.ease;
  const dist = MOTION.dir.dist * (forward ? 1 : -1);
  const h1 = next.offsetHeight;
  const news = [...next.children] as HTMLElement[];
  const pos = next.style.position;
  next.style.position = "relative";
  for (const n of news) {
    n.animate({ transform: [`translateX(${dist}px)`, "none"] }, { duration: d, easing: e });
    n.animate({ opacity: [0, 1] }, { duration: d * 0.65, delay: d * 0.12, easing: FADE_EASE, fill: "backwards" });
  }
  for (const g of olds) {
    next.append(g);
    g.animate({ transform: ["none", `translateX(${-dist}px)`] }, { duration: d, easing: e, fill: "both" });
    g.animate({ opacity: [1, 0] }, { duration: d * 0.5, easing: FADE_EASE, fill: "both" });
  }
  // 站數不同：卡片高度跟著變，多出來的內容只在卡片裡面出現
  const tall = Math.max(h0, h1);
  const box = next.animate({ height: [`${h0}px`, `${h1}px`] }, { duration: d, easing: e });
  if (h0 !== h1) {
    const cut = [...news, ...olds];
    for (const c of cut) {
      const top = c.getBoundingClientRect().top - next.getBoundingClientRect().top;
      const h = c.offsetHeight;
      const at = (H: number) => `inset(-20px -20px ${Math.max(top + h - H, -20)}px -20px)`;
      if (top + h <= Math.min(h0, h1)) continue;
      c.animate({ clipPath: [at(Math.min(h0, tall)), at(Math.min(h1, tall))] }, { duration: d, easing: e, fill: "backwards" });
    }
  }
  const done = () => {
    olds.forEach((g) => g.remove());
    next.style.position = pos;
  };
  box.onfinish = done;
  box.oncancel = done;
}

// ── 打開網站的進場 ──

export function intro() {
  if (prefersReducedMotion()) return;
  const d = MOTION.intro.dur;
  const e = MOTION.intro.ease;
  const gap = MOTION.intro.stagger;
  const card = page();
  if (!card) return;
  const chart = card.lastElementChild as HTMLElement;
  // 站名
  all("ol > li > span:first-child > span", chart).forEach((el, i) =>
    el.animate([{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], { duration: d, delay: i * gap, easing: e, fill: "backwards" }),
  );
  // 圓牌與倒數
  [...(card.firstElementChild?.children ?? [])].slice(1).forEach((el, k) =>
    el.animate([{ opacity: 0, transform: "scale(.8)" }, { opacity: 1, transform: "none" }], { duration: d, delay: k * MOTION.intro.routes, easing: e, fill: "backwards" }),
  );
  [...chart.querySelectorAll<HTMLElement>(":scope > div[aria-hidden]")].forEach((col, k) => {
    const rail = col.firstElementChild as HTMLElement;
    const base = (k + 1) * MOTION.intro.routes;
    const [track, ...rest] = [...rail.children] as HTMLElement[];
    const dots = rest.filter((x) => x.hasAttribute("data-dot"));
    const cars = rest.filter((x) => !x.hasAttribute("data-dot"));
    const span = d + (dots.length - 1) * gap;
    track.style.transformOrigin = "top";
    const t = track.animate({ transform: ["scaleY(0)", "none"] }, { duration: span, delay: base, easing: IN_OUT, fill: "backwards" });
    t.onfinish = () => (track.style.transformOrigin = "");
    dots.forEach((dot, i) =>
      dot.animate([{ opacity: 0, transform: "scale(0)" }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: "none" }], { duration: d * 0.7, delay: base + i * gap + d * 0.2, easing: e, fill: "backwards" }),
    );
    cars.forEach((c) => c.animate({ opacity: [0, 1] }, { duration: d * 0.7, delay: base + span * 0.75, easing: FADE_EASE, fill: "backwards" }));
  });
}

// ── 介紹頁換卡 ──

const guideCard = () => document.querySelector<HTMLElement>('main[aria-labelledby="ob-title"] > div:nth-child(2)');
export function guideStep(change: () => void) {
  const old = guideCard();
  if (prefersReducedMotion() || !old) return flushSync(change);
  const r = old.getBoundingClientRect();
  const g = ghost(old);
  flushSync(change);
  const next = guideCard();
  if (!next || next === old) return;
  // 正式頁自己的淡入先停掉，換成這裡的
  next.getAnimations().forEach((a) => a.cancel());
  g.style.cssText += `;position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY}px;width:${r.width}px;height:${r.height}px;animation:none;pointer-events:none`;
  g.querySelectorAll<HTMLElement>("*").forEach((x) => (x.style.animation = "none"));
  document.body.append(g);
  const d = MOTION.guide.dur;
  const dist = MOTION.guide.dist;
  const o = { duration: d, easing: MOTION.guide.ease, fill: "both" as const };
  g.animate({ transform: ["none", `translateX(${-dist}px)`] }, o).onfinish = () => g.remove();
  g.animate({ opacity: [1, 0] }, { duration: d * 0.35, easing: FADE_EASE, fill: "both" });
  next.animate({ transform: [`translateX(${dist}px)`, "none"] }, { ...o, fill: "none" });
  next.animate({ opacity: [0, 1] }, { duration: d * 0.65, delay: d * 0.2, easing: FADE_EASE, fill: "backwards" });
}

// ── 離你最近的站 ──

export function markHere() {
  if (prefersReducedMotion()) return;
  const d = MOTION.here.dur;
  for (const pill of all("main ol li span.bg-primary-pale[aria-hidden]")) {
    const arrow = pill.nextElementSibling as Element | null;
    const w = pill.offsetWidth;
    const h = pill.offsetHeight;
    // 用寬度展開，兩端一直是正圓，陰影也完整
    pill.style.insetInlineEnd = "auto";
    const a = pill.animate({ width: [`${h}px`, `${w}px`] }, { duration: d, delay: d * 0.25, easing: MOTION.here.ease, fill: "both" });
    pill.animate({ opacity: [0, 1] }, { duration: d * 0.35, easing: FADE_EASE, fill: "both" });
    a.onfinish = () => {
      pill.style.insetInlineEnd = "";
      a.cancel();
    };
    arrow?.animate({ transform: [`translateY(${-MOTION.here.drop}px)`, "none"] }, { duration: d * 0.8, easing: MOTION.here.ease });
    arrow?.animate({ opacity: [0, 1] }, { duration: d * 0.3, easing: "ease-out" });
  }
}


