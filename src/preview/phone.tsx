// 測試頁裡「手機」的內容（preview-phone.html）：正式頁的 App 原封不動，外面由 world.ts 餵資料、由 scenes.ts 的劇本操作。
import { nextFrame, realTimeout, finishAll, advance, resetWorld, servedCount, setBuses, setPlace, setRate } from "./world";
import "./times";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import "@/styles.css";
import "./phone.css";
import App from "@/App";
import { getLang, setLang } from "@/i18n";
import { followTheme } from "@/theme";
import { SCENES, type Setup, type Stage } from "./scenes";

export type PhoneEvent = { say?: string; /** 起始畫面擺好了 */ ready?: boolean; done?: boolean };
export type Phone = {
  /** start：等它完成才開演（兩支手機同時開始） */
  play: (id: string, on: (e: PhoneEvent) => void, start: Promise<void>) => void;
  /** 每段動畫的時間，照這支手機目前用的 */
  specs: Record<string, [string, string][]>;
  rate: (r: number) => void;
  theme: (t: "light" | "dark") => void;
};
declare global {
  interface Window {
    phone?: Phone;
  }
}

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
followTheme();

const host = document.getElementById("root")!;
const finger = document.createElement("span");
finger.className = "finger";
document.body.append(finger);

let root: Root | undefined;
/** 換一段就加一；舊的那一段醒來發現不是自己就停 */
let run = 0;
class Stopped extends Error {}

function find(sel: string) {
  const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.getClientRects().length);
  if (!el) throw new Error(`找不到 ${sel}`);
  return el;
}

async function mount(s: Setup, check: () => void) {
  root?.unmount();
  held?.up();
  if (getLang() !== "zh") setLang("zh");
  resetWorld(s.guide ? { hash: "info" } : s);
  const n = servedCount();
  root = createRoot(host);
  flushSync(() => root!.render(<App />));
  if (s.guide) flushSync(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "重新看使用說明")!.click());
  return async () => {
    // 等第一筆即時資料畫好（兩個檔），再把起始畫面還在動的東西直接收尾
    for (let i = 0; i < 90 && servedCount() < n + 2; i++) await nextFrame();
    await new Promise((r) => realTimeout(r, 80));
    check();
    if (s.scroll) find(s.scroll).scrollIntoView({ block: "center" });
    finishAll();
    await nextFrame();
    check();
  };
}

let held: { up: () => void } | undefined;
function touch(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  finger.style.translate = `${r.left + r.width / 2}px ${r.top + r.height / 2}px`;
  finger.dataset.on = "";
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  held = {
    up() {
      held = undefined;
      delete finger.dataset.on;
      dispatchEvent(new PointerEvent("pointerup"));
    },
  };
  return held;
}

async function play(id: string, on: (e: PhoneEvent) => void, start: Promise<void>) {
  const me = ++run;
  const check = () => {
    if (me !== run) throw new Stopped();
  };
  const wait = (t: number) => new Promise<void>((ok, no) => setTimeout(() => (me === run ? ok() : no(new Stopped())), t));
  const scene = SCENES.find((s) => s.id === id)!;
  const press = async (sel: string, t: number) => {
    const h = touch(find(sel));
    await wait(t);
    h.up();
  };
  const stage: Stage = {
    say: (text) => on({ say: text }),
    wait,
    buses: (l) => setBuses(l),
    advance,
    place: (pos) => {
      setPlace(pos);
      advance(0);
    },
    open: async (s) => void (await mount(s, check)),
    press,
    tap: async (sel) => {
      const el = find(sel);
      await press(sel, 140);
      el.click();
    },
  };
  try {
    on({ say: "起始畫面" });
    await (await mount(scene.setup, check))();
    on({ ready: true });
    await start;
    await wait(700);
    await scene.play(stage);
    on({ done: true });
  } catch (e) {
    if (!(e instanceof Stopped)) throw e;
  }
}

window.phone = {
  play: (id, on, start) => void play(id, on, start),
  specs: Object.fromEntries(SCENES.map((s) => [s.id, s.spec])),
  rate: setRate,
  theme: (t) => void (document.documentElement.dataset.theme = t),
};
parent.postMessage("phone-ready", location.origin);
