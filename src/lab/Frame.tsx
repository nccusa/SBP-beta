// 手機畫面：正式頁的四個畫面（首頁、路線頁、班表頁、介紹頁）接上模擬資料，在 iframe 裡跑。
// 換頁、切換都攔下來交給 effects.ts；關掉動畫時就是正式頁現在的樣子。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Live } from "@/live";
import { NO_VEHICLES } from "@/components/bus/vehicles";
import { useBuses } from "@/useBuses";
import { STOP_COORDS } from "@/geo";
import { BusRouteRealtime } from "@/screens/BusRouteRealtime";
import { Onboarding } from "@/screens/Onboarding";
import { ScheduleInfo, type Mode } from "@/screens/ScheduleInfo";
import { StationsOverview } from "@/screens/StationsOverview";
import * as fx from "./effects";
import type { Id, ToFrame, ToShell } from "./registry";

const START = 10 * 60 + 13;
/** 沒有在示範時，每隔幾秒過一分鐘 */
const TICK_MS = 9000;
const HERE = "藝文中心";

// 定位用假的：預設查不到，示範「最近的站」時才給座標
let fakePos: [number, number] | null = null;
function fakeEnvironment() {
  // 儲存空間換成只在記憶體的，試驗台不會改到正式頁存在同一個網域的設定
  const mem = new Map([["sbp.geo", "on"]]);
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  for (const area of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, area, { value: store, configurable: true });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok: (p: unknown) => void, no: () => void) => (fakePos ? ok({ coords: { latitude: fakePos[0], longitude: fakePos[1] } }) : no()),
    },
  });
}
fakeEnvironment();

const post = (m: ToShell) => parent.postMessage(m, "*");
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const raf2 = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const visible = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length > 0);

type View = { hash: string; guide: boolean; home: number };

export function Frame() {
  const [mins, setMins] = useState(START);
  const [view, setView] = useState<View>({ hash: "", guide: false, home: 0 });
  const [mode, setMode] = useState<Mode>("weekday");
  const [failed, setFailed] = useState(false);
  const override = useMemo(() => ({ on: true, mins, weekend: false }), [mins]);
  const { now, isWeekend, computed, live, vehicles, etas } = useBuses(override);
  const status: Live["status"] = failed ? "error" : live.status;
  const cars = failed ? {} : vehicles;

  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  });
  const homeY = useRef(0);

  const go = useCallback((hash: string) => {
    const from = viewRef.current.hash;
    if (from === hash) return;
    if (from === "") homeY.current = scrollY;
    fx.navigate(from, hash, () => {
      flushSync(() => setView((v) => ({ ...v, hash, guide: false })));
      // 正式頁現在每次換頁都回到最上面；「進出路線頁」有開時，返回首頁要回到原本的位置
      scrollTo(0, hash === "" && fx.active("nav") ? homeY.current : 0);
    });
  }, []);

  // 攔下切換器、連結、收合與介紹頁的按鈕
  useEffect(() => {
    // 已經處理過、重新送出的點擊直接放行
    let pass = false;
    const again = (el: HTMLElement) => () => {
      pass = true;
      // 不用 el.click()：自動示範本身就是 click()，巢狀呼叫會被瀏覽器忽略
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      pass = false;
    };
    const click = (e: MouseEvent) => {
      if (pass) return;
      const t = e.target as HTMLElement;
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      const a = t.closest<HTMLAnchorElement>('a[href^="#"]');
      if (a) {
        stop();
        return go(a.getAttribute("href")!.slice(1));
      }
      const sum = t.closest<HTMLElement>("summary");
      if (sum) {
        if (fx.toggleFold(sum)) stop();
        return;
      }
      const radio = t.closest<HTMLElement>('[role="radio"]');
      if (radio) {
        if (radio.getAttribute("aria-checked") === "true") return;
        stop();
        const group = radio.parentElement!;
        const i = [...group.querySelectorAll('[role="radio"]')].indexOf(radio);
        return group.getAttribute("aria-label") === "班表" ? fx.switchDay(again(radio)) : fx.switchDir(again(radio), i > 0);
      }
      const b = t.closest<HTMLElement>('main[aria-labelledby="ob-title"] button');
      if (b && /下一步|略過/.test(b.textContent ?? "")) {
        stop();
        fx.guideStep(again(b));
      }
    };
    const down = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(fx.PRESSABLE);
      if (el) fx.pressDown(el);
    };
    addEventListener("click", click, true);
    addEventListener("pointerdown", down);
    addEventListener("pointerup", fx.pressUp);
    addEventListener("pointercancel", fx.pressUp);
    return () => {
      removeEventListener("click", click, true);
      removeEventListener("pointerdown", down);
      removeEventListener("pointerup", fx.pressUp);
      removeEventListener("pointercancel", fx.pressUp);
    };
  }, [go]);

  const run = useRef(0);
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden && !run.current) fx.countTo(() => setMins((m) => (m > 20 * 60 ? START : m + 1)));
    }, TICK_MS);
    return () => clearInterval(id);
  }, []);

  // ── 自動示範 ──
  useEffect(() => {
    let token = 0;
    const jump = (v: Partial<View>, y: number | (() => number) = 0) => {
      flushSync(() => {
        setFailed(false);
        setMode("weekday");
        setView((o) => ({ hash: "", guide: false, home: o.home, ...v }));
      });
      scrollTo({ top: typeof y === "function" ? y() : y, behavior: "instant" });
    };
    const centre = (sel: string) => () => {
      const el = visible(sel)[0];
      return el ? el.getBoundingClientRect().top + scrollY - innerHeight * 0.55 : 0;
    };
    const locate = (p: [number, number] | null) => {
      fakePos = p;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    /** 各項示範要停在哪個畫面 */
    const scene = (id: Id) => {
      if (id !== "here") locate(null);
      if (id === "nav" || id === "press") jump({}, centre('a[href="#route-2"] span.text-xl'));
      else if (id === "fold") jump({ hash: "route-2" }, centre("summary"));
      else if (id === "day") jump({ hash: "info" });
      else if (id === "guide") jump({ guide: true, home: Date.now() });
      else jump({});
    };
    const play = async (id: Id) => {
      const me = ++token;
      run.current = me;
      document.querySelectorAll("[data-lab-touch]").forEach((x) => x.remove());
      post({ lab: 1, t: "playing", on: true });
      const slow = () => 1 / fx.lab.speed;
      const p = () => fx.lab.cfg[id].p;
      const live = () => me === token;
      const pause = async (ms: number) => {
        await wait(ms);
        if (!live()) throw new Error("stop");
      };
      /** 播完再多停一下，看得清楚結果 */
      const settle = (extra = 700) => pause(Number(p().dur ?? 400) * slow() + extra);
      const tap = async (el: HTMLElement | undefined, click = true) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dot = document.createElement("span");
        dot.dataset.labTouch = "";
        dot.style.cssText = `position:fixed;left:${r.left + r.width / 2 - 18}px;top:${r.top + r.height / 2 - 18}px;width:36px;height:36px;border-radius:99px;background:#3e3e3e40;border:1px solid #ffffff80;pointer-events:none;z-index:99`;
        document.body.append(dot);
        dot.animate([{ opacity: 0, transform: "scale(1.5)" }, { opacity: 1, transform: "none" }], { duration: 160, easing: "ease-out" });
        try {
          await pause(160);
          fx.pressDown(el);
          await pause(Number(fx.lab.cfg.press.p.down) * slow() + (click ? 40 : 260));
        } finally {
          fx.pressUp();
          dot.remove();
        }
        if (click) el.click();
      };
      try {
        scene(id);
        await raf2();
        await pause(450);
        if (id === "nav") {
          await tap(visible('a[href="#route-2"]').find((x) => x.querySelector(".text-xl")));
          await settle(900);
          await tap(visible('header button[aria-label="返回"]')[0]);
          await settle(300);
        } else if (id === "press") {
          for (const el of visible("ul.numo-card a[href]").slice(0, 3)) {
            await tap(el, false);
            await pause(Number(p().up) * slow() + 160);
          }
          scrollTo({ top: 0, behavior: "instant" });
          await pause(300);
          for (const el of [...visible('main a[href^="#route-"]').slice(0, 3), ...visible('[role="radio"]').slice(1, 2)]) {
            await tap(el, false);
            await pause(Number(p().up) * slow() + 160);
          }
        } else if (id === "count") {
          for (const hash of ["", "route-2"]) {
            if (hash) jump({ hash });
            await pause(400);
            for (let i = 0; i < 3; i++) {
              fx.countTo(() => setMins((m) => m + 1));
              await settle(900);
            }
          }
        } else if (id === "fold") {
          await tap(visible("summary")[0]);
          await settle(1100);
          await tap(visible("summary")[0]);
          await settle(200);
        } else if (id === "day") {
          await tap(visible('[role="radio"]')[1]);
          await settle(1100);
          await tap(visible('[role="radio"]')[0]);
          await settle(200);
        } else if (id === "dir") {
          for (const hash of ["", "route-2"]) {
            if (hash) jump({ hash });
            await pause(400);
            await tap(visible('[role="radio"][aria-checked="false"]')[0]);
            await settle(800);
            await tap(visible('[role="radio"][aria-checked="false"]')[0]);
            await settle(700);
          }
        } else if (id === "intro") {
          flushSync(() => setView((v) => ({ ...v, home: Date.now() })));
          fx.intro();
          await settle(1200);
        } else if (id === "guide") {
          for (let i = 0; i < 2; i++) {
            await tap(visible("main button").find((b) => b.textContent === "下一步"));
            await settle(900);
          }
          await tap(visible("main button").find((b) => b.textContent === "先不要"));
          await settle(300);
        } else if (id === "here") {
          locate(null);
          await pause(700);
          locate(STOP_COORDS[HERE]);
          await settle(900);
        } else if (id === "notice") {
          fx.notice(() => setFailed(true));
          await settle(1300);
          fx.notice(() => setFailed(false));
          await settle(300);
        }
      } catch {
        /* 被下一次播放取代 */
      }
      if (live()) {
        run.current = 0;
        post({ lab: 1, t: "playing", on: false });
      }
    };
    const onMessage = (e: MessageEvent<ToFrame>) => {
      const m = e.data;
      if (e.source !== parent || m?.lab !== 1) return;
      if (m.t === "cfg") {
        Object.assign(fx.lab, { cfg: m.cfg, sel: m.sel, speed: m.speed, on: m.on });
        const th = m.dark ? "dark" : "light";
        if (document.documentElement.dataset.theme !== th) document.documentElement.dataset.theme = th;
      } else if (m.t === "show") {
        token++;
        run.current = 0;
        post({ lab: 1, t: "playing", on: false });
        scene(m.id);
        if (m.id === "here") locate(STOP_COORDS[HERE]);
      } else if (m.t === "play") void play(m.id);
    };
    // 自己動手操作就停掉示範
    const user = (e: Event) => {
      if (!e.isTrusted || !run.current) return;
      token++;
      run.current = 0;
      post({ lab: 1, t: "playing", on: false });
    };
    addEventListener("message", onMessage);
    addEventListener("pointerdown", user, true);
    addEventListener("wheel", user, { capture: true, passive: true });
    post({ lab: 1, t: "ready" });
    return () => {
      token++;
      removeEventListener("message", onMessage);
      removeEventListener("pointerdown", user, true);
      removeEventListener("wheel", user, true);
    };
  }, []);

  // 最近的站標出來的那一刻（由首頁元件自己決定）接上進場
  useEffect(() => {
    let on = false;
    const o = new MutationObserver(() => {
      const has = visible("main ol li span.bg-primary-pale[aria-hidden]").length > 0;
      if (has && !on) fx.markHere();
      on = has;
    });
    o.observe(document.body, { childList: true, subtree: true });
    return () => o.disconnect();
  }, []);

  const routeNo = /^route-(\d)/.exec(view.hash)?.[1];
  let screen;
  if (view.guide) screen = <Onboarding key={view.home} onDone={() => fx.leaveGuide(() => { flushSync(() => setView((v) => ({ ...v, hash: "", guide: false }))); scrollTo(0, 0); })} />;
  else if (routeNo)
    screen = (
      <BusRouteRealtime
        key={routeNo}
        no={routeNo}
        today={computed.find(({ r }) => r.no === routeNo)}
        now={now}
        isWeekend={isWeekend}
        vehicles={cars[routeNo] ?? NO_VEHICLES}
        etas={etas[routeNo]}
        testMins={mins}
        liveStatus={status}
        onBack={() => go("")}
      />
    );
  else if (view.hash === "info") screen = <ScheduleInfo mode={mode} today="weekday" onMode={setMode} now={now} onGuide={() => setView((v) => ({ ...v, guide: true, home: Date.now() }))} onBack={() => go("")} />;
  else screen = <StationsOverview key={view.home} computed={computed} isWeekend={isWeekend} now={now} vehicles={cars} liveStatus={status} />;

  return (
    <div className="min-h-dvh select-none">
      <div className="mx-auto min-h-dvh w-full max-w-[560px]">{screen}</div>
    </div>
  );
}
