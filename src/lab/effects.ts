// 試驗台的動畫本體：全部從外面量測、操作正式元件的 DOM，正式元件一行都沒改。
// 共同規則：第一格＝原本的樣子、最後一格＝正式頁靜止時的樣子，播完就把自己加的東西拿乾淨。
import { flushSync } from "react-dom";
import { CURVES, type Config, type Id, type Values } from "./registry";

/** 目前的設定（由外殼傳進來） */
export const lab: { cfg: Config; sel: Id; speed: number; on: boolean } = { cfg: {} as Config, sel: "nav", speed: 1, on: true };

/** 這一項現在要不要生效：正在看的那一項一定生效，其他的看有沒有選「導入」 */
export const active = (id: Id) => lab.on && (lab.sel === id || lab.cfg[id]?.decision === "yes");
const P = (id: Id): Values => lab.cfg[id].p;
const num = (id: Id, k: string) => Number(P(id)[k]);
const ms = (v: number) => v / lab.speed;
const ease = (id: Id) => CURVES[String(P(id).curve)] ?? CURVES.ios;
/** 透明度不用會超過 1 的曲線 */
const FADE_EASE = "cubic-bezier(.3,0,.4,1)";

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

export function navigate(from: string, to: string, change: () => void) {
  if (!active("nav")) return flushSync(change);
  const back = to === "";
  const d = ms(num("nav", "dur"));
  const e = ease("nav");
  const style = P("nav").style;
  const dist = num("nav", "dist") * (back ? -1 : 1);
  let css: string;
  if (style === "push") {
    css = `@keyframes lab-l{to{transform:translateX(-28%)}}@keyframes lab-r{from{transform:translateX(100%)}}
@keyframes lab-l2{from{transform:translateX(-28%)}}@keyframes lab-r2{to{transform:translateX(100%)}}
::view-transition-old(root),::view-transition-new(root){mix-blend-mode:normal;animation:${d}ms ${e === CURVES.spring ? CURVES.ios : e} both}
::view-transition-old(root){animation-name:${back ? "lab-r2" : "lab-l"};${back ? "z-index:1" : ""}}
::view-transition-new(root){animation-name:${back ? "lab-l2" : "lab-r"}}`;
  } else {
    css = `@keyframes lab-out{to{opacity:0}}@keyframes lab-in{from{opacity:0}}@keyframes lab-up{from{transform:translateY(${dist}px)}}
::view-transition-old(root){animation:lab-out ${d * 0.6}ms ${FADE_EASE} both}
::view-transition-new(root){animation:lab-in ${d * 0.75}ms ${d * 0.1}ms ${FADE_EASE} both,lab-up ${d}ms ${e} both}
::view-transition-group(lab-title){animation-duration:${d}ms;animation-timing-function:${e};z-index:2}
::view-transition-old(lab-title),::view-transition-new(lab-title){height:100%;width:100%;animation-duration:${d * 0.6}ms}`;
  }
  // 標題的外框要剛好包住字，才不會在縮放時被拉寬
  const h1 = () => all("header h1")[0];
  const hug = (el?: HTMLElement) => el && ((el.style.flex = "none"), (el.style.width = "fit-content"), (el.style.marginInlineEnd = "auto"));
  let head: HTMLElement | undefined;
  runVT(
    css,
    () => {
      unname();
      if (style !== "title") return;
      if (back) {
        head = h1();
        hug(head);
        name(head, "lab-title");
      } else {
        const t = rowTitle(to);
        if (inView(t)) name(t, "lab-title");
      }
    },
    () => {
      const morph = named.length > 0;
      unname();
      flushSync(change);
      if (!morph) return;
      if (back) {
        const t = rowTitle(from);
        if (inView(t)) name(t, "lab-title");
      } else {
        head = h1();
        hug(head);
        name(head, "lab-title");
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
  if (!active("guide")) return flushSync(change);
  const d = ms(num("guide", "dur"));
  runVT(
    `@keyframes lab-out{to{opacity:0}}@keyframes lab-in{from{opacity:0}}::view-transition-old(root){animation:lab-out ${d * 0.6}ms ${FADE_EASE} both}::view-transition-new(root){animation:lab-in ${d}ms ${d * 0.2}ms ${FADE_EASE} both}`,
    unname,
    () => flushSync(change),
    unname,
  );
}

// ── 平日、假日 ──

export function switchDay(change: () => void) {
  if (!active("day")) return flushSync(change);
  const d = ms(num("day", "dur"));
  const e = ease("day");
  const move = P("day").style === "move";
  // 同一張卡片前後用同一個名字（路線卡用標題文字認，平日與假日的 id 不同）
  const tag = () => {
    unname();
    const main = all("main")[0];
    if (!move) return name(main?.lastElementChild as HTMLElement, "lab-list");
    all("main .numo-card").forEach((c, i) => {
      const t = c.querySelector("h2,h3")?.textContent?.trim() ?? `x${i}`;
      const key = [...t].map((ch) => ch.codePointAt(0)!.toString(36)).join("");
      name(c, `lab-${key}`);
    });
  };
  runVT(
    `:root{view-transition-name:none}::view-transition{background:none}
@keyframes lab-gone{to{opacity:0;transform:scale(.97)}}@keyframes lab-come{from{opacity:0;transform:scale(.97)}}
::view-transition-group(*){animation-duration:${d}ms;animation-timing-function:${e}}
::view-transition-old(*),::view-transition-new(*){animation-duration:${d * 0.45}ms;animation-timing-function:${FADE_EASE}}
::view-transition-old(*):only-child{animation:lab-gone ${d * 0.5}ms ${FADE_EASE} both}
::view-transition-new(*):only-child{animation:lab-come ${d * 0.6}ms ${d * 0.4}ms ${FADE_EASE} both}`,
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
  const s = num("press", "scale") / 100;
  // 整列寬的元素縮放幅度減半，不然兩端會移動太多
  return el.offsetWidth > 200 ? 1 - (1 - s) / 2 : s;
};
export function pressDown(el: HTMLElement) {
  if (!active("press") || held.has(el)) return;
  // 切換器只縮字，選取塊不動
  const o = { duration: ms(num("press", "down")), easing: "ease-out", fill: "forwards" as const };
  const list = [el.animate({ transform: `scale(${spec(el)})` }, o)];
  const arrow = el.querySelector<HTMLElement>(":scope > img:last-child");
  if (arrow) list.push(arrow.animate({ transform: `translateX(${num("press", "nudge")}px)` }, o));
  held.set(el, list);
}
export function pressUp() {
  for (const [el, list] of held) {
    held.delete(el);
    for (const a of list) {
      const t = (a.effect as KeyframeEffect).target as HTMLElement;
      const from = getComputedStyle(t).transform;
      a.cancel();
      t.animate([{ transform: from }, { transform: "none" }], { duration: ms(num("press", "up")), easing: ease("press") });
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

/** 時間往前走時的數字：只滾有變的那幾位 */
export function countTo(change: () => void) {
  if (!active("count")) return flushSync(change);
  const old = new Map(counters().map((el) => [el, { text: el.textContent, g: glyphs(el) }]));
  flushSync(change);
  const d = ms(num("count", "dur"));
  const e = ease("count");
  const roll = P("count").style === "roll";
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
      if (roll && sameUnit) s.animate({ transform: ["none", `translateY(${(-x.h * num("count", "dist")) / 100}px)`] }, opt);
      s.animate({ opacity: [1, 0] }, fadeOpt);
    };
    const ins = (x: Glyph) => {
      const s = put(x);
      if (roll && sameUnit) s.animate({ transform: [`translateY(${(x.h * num("count", "dist")) / 100}px)`, "none"] }, opt);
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
      layer.remove();
      kids.forEach((k) => k.cancel());
    };
    hide.onfinish = done;
    hide.oncancel = done;
  }
}

// ── 展開更早的班次 ──

const folding = new WeakMap<HTMLDetailsElement, { open: boolean; a: Animation }>();
/** 回傳 true 表示已經接手，瀏覽器不要自己開合 */
export function toggleFold(summary: HTMLElement): boolean {
  const box = summary.closest("details");
  const body = summary.nextElementSibling as HTMLElement | null;
  if (!box || !body || !active("fold")) return false;
  const run = folding.get(box);
  const opening = run ? !run.open : !box.open;
  const d = ms(num("fold", "dur"));
  const e = ease("fold");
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
    { duration: d, easing: e === CURVES.spring ? CURVES.ios : e, fill: "both" },
  );
  folding.set(box, { open: opening, a });
  if (opening && !run) {
    [...body.children].forEach((c, i) =>
      c.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: d * 0.8, delay: ms(i * num("fold", "stagger")), easing: "ease-out", fill: "backwards" }),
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
  if (!active("dir") || !card) return flushSync(change);
  const h0 = card.offsetHeight;
  const olds = [...card.children].filter((c) => !c.hasAttribute("data-lab-ghost")).map((c) => {
    const el = c as HTMLElement;
    const g = ghost(el);
    g.dataset.labGhost = "";
    g.style.position = "absolute";
    g.style.left = `${el.getBoundingClientRect().left - card.getBoundingClientRect().left}px`;
    g.style.width = `${el.offsetWidth}px`;
    g.style.top = `${el.getBoundingClientRect().top - card.getBoundingClientRect().top}px`;
    g.style.margin = "0";
    return g;
  });
  card.querySelectorAll(":scope > [data-lab-ghost]").forEach((x) => x.remove());
  flushSync(change);
  const next = page();
  if (!next || next === card) return;
  const d = ms(num("dir", "dur"));
  const e = ease("dir");
  const dist = P("dir").style === "slide" ? num("dir", "dist") * (forward ? 1 : -1) : 0;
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
  const box = next.animate({ height: [`${h0}px`, `${h1}px`] }, { duration: d, easing: e === CURVES.spring ? CURVES.ios : e });
  if (h0 !== h1) {
    const cut = [...news, ...olds];
    for (const c of cut) {
      const top = c.getBoundingClientRect().top - next.getBoundingClientRect().top;
      const h = c.offsetHeight;
      const at = (H: number) => `inset(-20px -20px ${Math.max(top + h - H, -20)}px -20px)`;
      if (top + h <= Math.min(h0, h1)) continue;
      c.animate({ clipPath: [at(Math.min(h0, tall)), at(Math.min(h1, tall))] }, { duration: d, easing: e === CURVES.spring ? CURVES.ios : e, fill: "backwards" });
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
  if (!active("intro")) return;
  const d = ms(num("intro", "dur"));
  const e = ease("intro");
  const gap = ms(num("intro", "stagger"));
  if (P("intro").style === "rise") {
    all("header, main [role=radiogroup], main .numo-card, main h2").forEach((el, i) =>
      el.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: d, delay: i * gap * 2, easing: e, fill: "backwards" }),
    );
    return;
  }
  const card = page();
  if (!card) return;
  const chart = card.lastElementChild as HTMLElement;
  // 站名
  all("ol > li > span:first-child > span", chart).forEach((el, i) =>
    el.animate([{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], { duration: d, delay: i * gap, easing: e, fill: "backwards" }),
  );
  // 圓牌與倒數
  [...(card.firstElementChild?.children ?? [])].slice(1).forEach((el, k) =>
    el.animate([{ opacity: 0, transform: "scale(.8)" }, { opacity: 1, transform: "none" }], { duration: d, delay: k * ms(num("intro", "routes")), easing: e, fill: "backwards" }),
  );
  [...chart.querySelectorAll<HTMLElement>(":scope > div[aria-hidden]")].forEach((col, k) => {
    const rail = col.firstElementChild as HTMLElement;
    const base = (k + 1) * ms(num("intro", "routes"));
    const [track, ...rest] = [...rail.children] as HTMLElement[];
    const dots = rest.filter((x) => x.style.width === "14px");
    const cars = rest.filter((x) => x.style.width !== "14px");
    const span = d + (dots.length - 1) * gap;
    track.style.transformOrigin = "top";
    const t = track.animate({ transform: ["scaleY(0)", "none"] }, { duration: span, delay: base, easing: CURVES.inOut, fill: "backwards" });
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
  if (!active("guide") || !old) return flushSync(change);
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
  const d = ms(num("guide", "dur"));
  const dist = num("guide", "dist");
  const o = { duration: d, easing: ease("guide"), fill: "both" as const };
  g.animate({ transform: ["none", `translateX(${-dist}px)`] }, o).onfinish = () => g.remove();
  g.animate({ opacity: [1, 0] }, { duration: d * 0.35, easing: FADE_EASE, fill: "both" });
  next.animate({ transform: [`translateX(${dist}px)`, "none"] }, { ...o, fill: "none" });
  next.animate({ opacity: [0, 1] }, { duration: d * 0.65, delay: d * 0.2, easing: FADE_EASE, fill: "backwards" });
}

// ── 離你最近的站 ──

export function markHere() {
  if (!active("here")) return;
  const d = ms(num("here", "dur"));
  for (const pill of all("main ol li span.bg-primary-pale[aria-hidden]")) {
    const arrow = pill.nextElementSibling as Element | null;
    const w = pill.offsetWidth;
    const h = pill.offsetHeight;
    // 用寬度展開，兩端一直是正圓，陰影也完整
    pill.style.insetInlineEnd = "auto";
    const a = pill.animate({ width: [`${h}px`, `${w}px`] }, { duration: d, delay: d * 0.25, easing: ease("here"), fill: "both" });
    pill.animate({ opacity: [0, 1] }, { duration: d * 0.35, easing: FADE_EASE, fill: "both" });
    a.onfinish = () => {
      pill.style.insetInlineEnd = "";
      a.cancel();
    };
    arrow?.animate({ transform: [`translateY(${-num("here", "drop")}px)`, "none"] }, { duration: d * 0.8, easing: ease("here") });
    arrow?.animate({ opacity: [0, 1] }, { duration: d * 0.3, easing: "ease-out" });
  }
}

// ── 抓不到位置的提示 ──

const NOTICE = 'main [role="status"] > .numo-card';
export function notice(change: () => void) {
  if (!active("notice")) return flushSync(change);
  const d = ms(num("notice", "dur"));
  const e = ease("notice");
  const blocks = () => {
    const main = all("main")[0];
    const flat = [...(main?.children ?? [])].flatMap((c) => (c.matches("div") && !c.matches(".numo-card,[role]") ? [...c.children] : [c]));
    return [...flat, ...all("footer")].filter((x): x is HTMLElement => x instanceof HTMLElement && shown(x) && !x.matches('[role="status"]'));
  };
  const before = new Map(blocks().map((b) => [b, b.getBoundingClientRect().top]));
  const old = all(NOTICE)[0];
  const r = old?.getBoundingClientRect();
  const g = old && ghost(old);
  flushSync(change);
  const now = all(NOTICE)[0];
  for (const b of blocks()) {
    const y = before.get(b);
    if (y === undefined) continue;
    const dy = y - b.getBoundingClientRect().top;
    if (Math.abs(dy) > 0.5) b.animate({ transform: [`translateY(${dy}px)`, "none"] }, { duration: d, easing: e, delay: old && !now ? d * 0.25 : 0, fill: "backwards" });
  }
  if (now && !old) now.animate([{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: d * 0.6, delay: d * 0.4, easing: "ease-out", fill: "backwards" });
  if (g && r && !now) {
    g.style.cssText += `;position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY}px;width:${r.width}px;pointer-events:none`;
    document.body.append(g);
    g.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.97)" }], { duration: d * 0.35, easing: FADE_EASE, fill: "both" }).onfinish = () => g.remove();
  }
}
