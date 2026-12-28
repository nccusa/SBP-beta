// 換頁。整個網站是一座舞台，每一頁是一層，照走過的順序一層一層往上疊，首頁永遠在最底下。
//
//   去新的一頁   從右邊推進來，疊在最上面，原本那一頁往左讓
//   往回走       反過來：上面的推出去，露出下面那一頁
//   走到一半     隨時可以反過來、或再去別頁：每一層都從現在的位置往新的目標走，不先跳到終點
//
// 從頭到尾只有一頁（base）留在文件裡、由它決定捲動；其他頁用 absolute 疊在畫面上對的地方，文件被捲動時跟著補。
// 全部停好、慣性也結束，才換手一次：拿掉離開的頁，捲到新的那一頁該在的位置。
//
// iPhone Safari 的三個限制（都是實機錄影看到的，2026-12-25）：
//   不能用 position:fixed   會被裁在狀態列和網址列之間，換手時內容才突然補滿
//   不能把頁面推到文件外面   文件一變寬，Safari 就把整個畫面縮小來容納。所以各頁放在 data-stage 裡，
//                          它的 overflow-x:clip 讓推出去的部分不算進文件寬度；viewport 的 minimum-scale=1 是第二道
//   換頁當下設的捲動位置不一定算數   所以走完才換手，之後再盯一下（momentum.ts）
import { flushSync } from "react-dom";
import { holdScroll, lockWheel, pinScroll, whenQuiet } from "@/momentum";
import { prefersReducedMotion } from "./motion";
import { MOTION } from "./moves";
import { all, clock } from "./scene";
import { GLIDE } from "./time";
import { joinLang } from "./transitions";

type Layer = { el: HTMLElement; /** 這一頁捲到哪裡 */ y: number; /** 疊的順序 */ z: number; /** 正在推出去 */ out?: boolean; move?: Animation };
type Stage = { base: string; to: string; layers: Map<string, Layer>; change: Change; done: () => void; stop: () => void };
/** 換好內容。gone：還沒走完、要先留著的頁（首頁一直都在，不用列） */
type Change = (gone: string[]) => void;

let stage: Stage | null = null;

const layerOf = (name: string) => document.querySelector<HTMLElement>(`[data-layer="${name}"]`);
const xOf = (el: Element) => new DOMMatrix(getComputedStyle(el).transform).e;

export type Trip = {
  from: string;
  to: string;
  /** 往回走（上一頁、關掉使用說明、回首頁） */
  back: boolean;
  /** 每一頁離開時捲到哪裡：往回走時回到原位；去新的一頁一律從頂端開始 */
  ys: Map<string, number>;
  change: Change;
  /** 寬螢幕換頁靠側邊欄，沒有左右的前後關係：內容淡入、上移 */
  wide: boolean;
  /** 直接換，不演：iPhone 側滑返回時系統自己已經演過一次 */
  plain?: boolean;
  /** 頁面自己會捲到要看的地方（#ride） */
  free?: boolean;
};

export function navigate({ from, to, back, ys, change, wide, plain, free }: Trip) {
  if (!stage) ys.set(from, scrollY);
  const y = back ? (ys.get(to) ?? 0) : 0;
  const still = plain || free || prefersReducedMotion();
  if (still || wide) {
    stage?.done();
    flushSync(() => change([]));
    if (!free) holdScroll(y);
    const main = all("main")[0];
    if (still || !main || to === "home") return;
    main.animate({ opacity: [0, 1] }, { duration: MOTION.nav.fade, easing: "ease-out" });
    main.animate({ transform: [`translateY(${MOTION.nav.rise}px)`, "none"] }, { duration: MOTION.nav.lift, easing: GLIDE });
    return;
  }

  const s = (stage ??= open(from));
  s.stop();
  s.to = to;
  s.change = change;
  const { dur, away, shade } = MOTION.nav;
  const out = document.documentElement.clientWidth + shade; // 多退一點，影子一開始不露出來
  const now = new Map([...s.layers].map(([name, l]) => [name, xOf(l.el)]));

  flushSync(() => change([...s.layers.keys()].filter((n) => n !== to && n !== "home")));
  if (!s.layers.has(to)) {
    const el = layerOf(to);
    if (!el) return s.done();
    const zs = [...s.layers.values()].map((l) => l.z);
    s.layers.set(to, { el, z: back ? Math.min(...zs) - 1 : Math.max(...zs) + 1, y });
    now.set(to, back ? -away * out : out);
    dress(s, to);
    joinLang(el);
  }
  const { z } = s.layers.get(to)!;
  for (const [name, l] of s.layers) {
    // 疊在上面的推出去；下面的往左讓，本來就在推出去的繼續走
    l.out = name !== to && (l.out || l.z > z);
    // 正在離開的不能再按，免得連按兩次返回就離開網站。擋在裡面那一層：外層照樣接住手指，不會按穿到下面那一頁
    (l.el.firstElementChild as HTMLElement).inert = name !== to;
    const goal = name === to ? 0 : l.out ? out : -away * out;
    const was = l.move;
    l.move = l.el.animate({ transform: [`translateX(${now.get(name)}px)`, `translateX(${goal}px)`] }, { duration: dur, easing: GLIDE, fill: "both" });
    was?.cancel();
  }
  const timer = clock(dur, () => (s.stop = whenQuiet(s.done)));
  s.stop = () => timer.cancel();
}

function open(from: string): Stage {
  const s: Stage = { base: from, to: from, layers: new Map(), change() {}, done: () => finish(s), stop() {} };
  s.layers.set(from, { el: layerOf(from)!, y: scrollY, z: 100 });
  dress(s, from);
  const unlock = lockWheel();
  const follow = () => s.layers.forEach((l, name) => name !== s.base && place(l));
  addEventListener("scroll", follow, { passive: true });
  s.done = () => {
    unlock();
    removeEventListener("scroll", follow);
    finish(s);
  };
  return s;
}
/** 疊在畫面上的位置，等於換手後捲到 y 的樣子 */
const place = (l: Layer) => void (l.el.style.top = `${scrollY - l.y}px`);

function dress(s: Stage, name: string) {
  const l = s.layers.get(name)!;
  // 首頁被別頁蓋住時 App 會把它藏起來；換頁途中要看得到。
  // 其他頁上下多留 120px 的底色：iPhone 的狀態列、浮動網址列後面也看得到頁面，不能透出下面那一頁
  l.el.style.cssText =
    `display:block!important;z-index:${l.z};position:${name === s.base ? "relative" : "absolute;left:0;right:0"};` +
    (name === "home" ? "" : `min-height:calc(100lvh + 120px);background:var(--background);box-shadow:0 -120px var(--background),0 0 ${MOTION.nav.shade}px #00000026`);
  if (name !== s.base) place(l);
}

/** 換手：從這一刻起，新的那一頁自己留在文件裡 */
function finish(s: Stage) {
  if (stage !== s) return;
  stage = null;
  const y = s.to === s.base ? scrollY : s.layers.get(s.to)!.y;
  s.stop();
  for (const l of s.layers.values()) {
    l.move?.cancel();
    l.el.style.cssText = "";
    (l.el.firstElementChild as HTMLElement).inert = false;
  }
  flushSync(() => s.change([]));
  pinScroll(y);
}
