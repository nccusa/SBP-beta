// 動畫的共同規則。每一格都要成立，不管正在演什麼、被什麼打斷。
import { MOTION } from "@/components/bus/moves";
import { TIME } from "@/components/bus/time";
import { FRAME } from "./ticker";

/**
 *   版面  畫面寬度、縮放、文件寬度永遠不變。iPhone 的 Safari 只要發現內容比螢幕寬，就會把整個畫面縮小（2026-12-25 的實機錄影）
 *   連續  看得到的東西只能用移的，不能從一格跳到另一個位置
 *   出沒  看得到的字不能突然冒出來或消失，要淡入淡出
 *   殘留  演完不留下樣式、動畫、不能按的區塊
 *   結果  不管怎麼打斷，最後的畫面和一步一步慢慢做的一樣
 */
export type Problem = { rule: "版面" | "連續" | "出沒" | "殘留" | "結果"; at: number; what: string };
export type Item = { name: string; text: string; /** 在那一頁裡的位置 */ x: number; /** 那一頁離左緣多遠 */ page: number; y: number; h: number; o: number; seen: boolean };
export type Shot = { t: number; width: number; scale: number; doc: number; scrollY: number; items: Map<string, Item> };

/** 一格最多移動多遠：最快的曲線（GLIDE）中段的速度，走完整個螢幕寬 */
const step = (far: number, dur = TIME.move) => ((FRAME * 2.4) / dur) * far + 4;
const STEP = step(460);
/** 整頁最遠：才剛從左邊讓開的位置回來，又要推出右邊 */
const PAGE_STEP = step((innerWidth + MOTION.nav.shade) * (1 + MOTION.nav.away), MOTION.nav.dur);

const ids = new WeakMap<Element, number>();
let n = 0;
const idOf = (el: Element) => ids.get(el) ?? (ids.set(el, ++n), n);

const own = (el: Element) => [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue!.trim()).join("");

/** 這一格的畫面 */
export function look(t: number): Shot {
  const items = new Map<string, Item>();
  // 每一頁自己的位置另外記：裡面的東西看的是在那一頁裡動了多少，兩種移動疊在一起時才不會誤判
  const op = new Map<Element, number>();
  const opacity = (el: Element | null): number => {
    if (!el || el === document.body) return 1;
    let o = op.get(el);
    if (o === undefined) {
      const s = getComputedStyle(el);
      o = (s.visibility === "hidden" ? 0 : Number(s.opacity)) * (s.visibility === "visible" && el.parentElement ? ignoreHidden(el.parentElement) : opacity(el.parentElement));
      op.set(el, o);
    }
    return o;
  };
  // visibility 可以在子層打開，不透明度要一路乘上去
  const alpha = new Map<Element, number>();
  const ignoreHidden = (el: Element | null): number => {
    if (!el || el === document.body) return 1;
    let o = alpha.get(el);
    if (o === undefined) alpha.set(el, (o = Number(getComputedStyle(el).opacity) * ignoreHidden(el.parentElement)));
    return o;
  };
  // 換頁時蓋在上面的那一頁擋住的，看不到
  const layers = [...document.querySelectorAll<HTMLElement>("[data-layer]")].filter((l) => l.getClientRects().length).map((l) => ({ l, z: Number(l.style.zIndex), left: l.getBoundingClientRect().left }));
  const count = new Map<string, number>();
  for (const el of document.querySelectorAll<HTMLElement>("#root *")) {
    const text = own(el);
    const kind = text ? "字" : el.matches(".numo-card") ? "卡片" : el.matches("[data-thumb]") ? "選取塊" : el.matches("[data-node]") ? "站點" : el.matches("[data-track]") ? "軌道" : el.matches("button") ? "按鈕" : el.matches(".shadow-crater") ? "凹框" : el.matches(".numo-divider") ? "分隔線" : "";
    // 收起來的 <details> 裡面量得到位置，但是看不到
    if (!kind || !el.checkVisibility() || el.closest(".sr-only, [data-edge]")) continue;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const o = Math.round(opacity(el) * 100) / 100;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const mine = layers.find(({ l }) => l.contains(el));
    const page = mine?.left ?? 0;
    const covered = !!mine && layers.some((x) => x.z > mine.z && cx > x.left);
    const base = `${kind}「${text.slice(0, 12)}」`;
    // 完全透明的不編號：換字時留著的舊字不算畫面上的東西
    const k = o ? (count.get(base) ?? 0) + 1 : `透明${idOf(el)}`;
    if (typeof k === "number") count.set(base, k);
    items.set(`${base}${k}`, {
      name: `${base}#${idOf(el)}`,
      text: kind + text,
      x: Math.round((r.left - page) * 10) / 10,
      page,
      y: Math.round(r.top * 10) / 10,
      h: r.height,
      o,
      seen: o > 0 && !covered && cx > 0 && cx < innerWidth && cy > 0 && cy < innerHeight,
    });
  }
  return { t, width: innerWidth, scale: visualViewport?.scale ?? 1, doc: document.documentElement.scrollWidth, scrollY: Math.round(scrollY), items };
}

/** 逐格比對 */
export function inspect(shots: Shot[], width: number): Problem[] {
  const out: Problem[] = [];
  const first = shots[0];
  const t0 = first.t;
  const say = (rule: Problem["rule"], t: number, what: string) => out.push({ rule, at: Math.round(t - t0), what });
  let wide = false;
  for (let i = 0; i < shots.length; i++) {
    const [a, b] = [shots[Math.max(0, i - 1)], shots[i]];
    if (!wide && (b.width !== width || b.scale !== 1 || b.doc > width)) {
      wide = true;
      say("版面", b.t, `寬 ${b.width}、縮放 ${b.scale}、文件 ${b.doc}（應為 ${width}）`);
    }
    const prev = new Map([...a.items.values()].map((x) => [x.name, x]));
    const now = new Map([...b.items.values()].map((x) => [x.name, x]));
    const near = (list: Iterable<Item>, x: Item) => {
      for (const y of list) if ((y.text === x.text ? y.o > 0.3 : digit(x) && digit(y)) && Math.abs(y.x - x.x) < STEP && Math.abs(y.y - x.y) < STEP) return true;
      return false;
    };
    for (const x of now.values()) {
      const p = prev.get(x.name);
      if (p?.seen && x.seen) {
        const d = Math.hypot(p.x - x.x, p.y - x.y);
        if (Math.abs(p.page - x.page) > PAGE_STEP) say("連續", b.t, `${x.name} 那一頁一格跳了 ${Math.round(Math.abs(p.page - x.page))}px`);
        if (d > STEP && Math.min(p.o, x.o) > 0.1) say("連續", b.t, `${x.name} 一格跳了 ${Math.round(d)}px（${p.x},${p.y} → ${x.x},${x.y}）`);
        // 兩個一樣的疊在同一個地方、一個淡掉另一個接手：看合起來多濃
        if (Math.abs(p.o - x.o) > 0.35 && Math.abs(stack(prev.values(), p) - stack(now.values(), x)) > 0.35) say("出沒", b.t, `${x.name} 不透明度 ${p.o} → ${x.o}`);
      } else if (x.seen && x.o > 0.35 && !p?.o && !(x.text === "軌道" && x.h < 20) && !near(prev.values(), x) && inside(x, first)) say("出沒", b.t, `${x.name} 突然出現（${x.o}）`);
    }
    for (const p of prev.values()) {
      if (!p.seen || p.o <= 0.35 || !inside(p, first)) continue;
      if (!now.get(p.name)?.o && !near(now.values(), p)) say("出沒", b.t, `${p.name} 突然消失（${p.o}）`);
    }
  }
  return out;
}
const stack = (list: Iterable<Item>, x: Item) => {
  let clear = 1;
  for (const y of list) if (y.text === x.text && Math.abs(y.x - x.x) < 2 && Math.abs(y.y - x.y) < 2) clear *= 1 - y.o;
  return 1 - clear;
};
/** 倒數的數字用滾的，舊的那一位直接換掉 */
const digit = (x: Item) => /^字\d+$/.test(x.text);
/** 離畫面邊緣遠的才算：從邊緣進出是正常的 */
const inside = (x: Item, s: Shot) => x.x + x.page > 30 && x.x + x.page < s.width - 60 && x.y > 30 && x.y < innerHeight - 40;

/** 演完之後不該留下的東西 */
export function residue(): Problem[] {
  const out: Problem[] = [];
  const say = (what: string) => out.push({ rule: "殘留", at: 0, what });
  for (const a of document.getAnimations().filter((a) => a.playState !== "finished")) {
    const el = (a.effect as KeyframeEffect | null)?.target;
    if (a.effect?.getComputedTiming().iterations !== Infinity && el?.closest("#root") && !el.closest("[data-guide-art]")) say(`動畫還在 ${el.tagName}.${String(el.className).slice(0, 40)}`);
  }
  for (const el of document.querySelectorAll("#root [inert]")) say(`不能按的區塊 ${el.tagName}`);
  for (const el of document.querySelectorAll<HTMLElement>("[data-layer],main .numo-card,main [role=group]")) if (el.getAttribute("style")) say(`樣式 ${el.tagName} ${el.getAttribute("style")!.slice(0, 80)}`);
  if (document.documentElement.style.cssText) say(`html 樣式 ${document.documentElement.style.cssText}`);
  return out;
}
