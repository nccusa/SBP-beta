// 三態動畫示範頁（anim-demo.html）：只看公車在環線上的三種狀態和它們之間的銜接，不接即時資料。
//
// 三種狀態
//   在站     車停在某一站：沿用現行的停靠綠點（綠 1 光暈＋外框），不放公車圖示
//   在路上   車在兩站之間：只把這一段路線標成綠 1，不另外畫車
//   預計抵達 車接下來要到的站：站點亮成現行的淡綠（綠 2，同「進站中」的站點）
//
// 銜接
//   收到抵達訊號 → 綠點從抵達站「長出來」，外圈依選的方案擴散；身後那段綠線同時收進站裡
//   有了下一站   → 下一站的淡綠簡單淡入（上一個預計抵達站的淡綠在綠點下面淡出）
//   在路上       → 綠點縮回站裡，綠線從剛離開的站描出去，線頭就是車的位置
//
// 時間與幅度都可在頁面下方調（params.ts）。
// React 狀態（停在哪站、在不在路上）負責綠點與淡綠；requestAnimationFrame 每格畫綠線（線頭 head、線尾 tail，沿環線的長度）。
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { BUS_DATA, type Route } from "@/data";
import { cn } from "@/lib/utils";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { rowsOf, sideLoop } from "@/components/bus/loop";
import { ROW, StopDot } from "@/components/bus/StationListWithProgress";
import { ARRIVE, CURVES, DEFAULTS, DEPART, RIPPLE, RIPPLES, curveOf, loadParams, saveParams, type Curve, type Params, type Ripple, type Slider } from "./params";

// ── 版面：和環線路線圖（LoopMap 的 side 版型）同一組數值 ──
const STEP = 64;
const PAD = { x: 16, top: 20, bottom: 16 };
const RAIL = { left: 22, right: 84, corner: 22 };
const NAME_X = 106;
const DOT = 20;
const CAR = 24;

/** 手動模式沒收到抵達訊號前，線頭最多畫到這段的多少（車不會自己進站） */
const MANUAL_CAP = 0.9;
/** 分段更新（模擬每 5 秒一筆 GPS）：一段路分幾次更新 */
const GPS_TICKS = 3;
/** 線頭追上新位置的時間常數（秒） */
const CHASE = 0.35;
/** 抵達訊號來時線還沒畫到站：快速補完（秒） */
const FINISH = 0.25;

type Phase = "stop" | "road";
type Mode = "auto" | "manual";
type Feed = "smooth" | "gps";
type SetParam = <K extends keyof Params>(k: K, v: Params[K]) => void;

const ROUTES = BUS_DATA.weekday;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** 寬螢幕（電腦）：中間是 iPhone 15 畫面，左右放控制與參數 */
const WIDE = "(min-width: 1100px)";
/** iPhone 15 的畫面大小（pt） */
const PHONE = { w: 393, h: 852, top: 54, bottom: 34 };

function useMedia(q: string) {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => set(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
}

/** 手機框在螢幕放不下時等比縮小；「實際大小」時不縮 */
function useFit(actual: boolean) {
  const [h, setH] = useState(() => innerHeight);
  useEffect(() => {
    const f = () => setH(innerHeight);
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return actual ? 1 : Math.min(1, (h - 48) / (PHONE.h + 24));
}

export type Ctl = { depart: () => void; arrive: () => void };

export function AnimDemo() {
  const [no, setNo] = useState("2");
  const [mode, setMode] = useState<Mode>("auto");
  const [feed, setFeed] = useState<Feed>("smooth");
  const [speed, setSpeed] = useState("1");
  const [params, setParams] = useState(loadParams);
  const [phase, setPhase] = useState<Phase>("stop");
  const [actual, setActual] = useState(false);
  useEffect(() => saveParams(params), [params]);
  const set: SetParam = (k, v) => setParams((p) => ({ ...p, [k]: v }));
  const ctl = useRef<Ctl>(null);
  const wide = useMedia(WIDE);
  const scale = useFit(actual);
  const r = ROUTES.find((x) => x.no === no)!;

  // ── 手機畫面裡的內容 ──
  const screen = (
    <>
      <header className="px-5">
        <h1 className="text-title3 text-text-primary">公車三態動畫示範</h1>
        <p className="mt-1 text-xs leading-[1.6] text-text-secondary">示範用，不接即時資料。</p>
      </header>
      <div className="px-4">
        <DirectionSegmentedControl label="路線" value={no} onChange={setNo} options={ROUTES.map((x) => ({ value: x.no, label: `${x.no} 路` }))} />
      </div>
      {/* 換路線、換模式時整張重來；參數即時生效，不重來 */}
      <Demo key={`${no}-${mode}-${feed}`} r={r} mode={mode} feed={feed} speed={Number(speed)} p={params} ctl={ctl} onPhase={setPhase} />
    </>
  );

  // ── 控制與參數 ──
  const manual = mode === "manual" && (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={btn} disabled={phase !== "stop"} onClick={() => ctl.current?.depart()}>
        開出（在路上）
      </button>
      <button type="button" className={btn} disabled={phase !== "road"} onClick={() => ctl.current?.arrive()}>
        收到抵達訊號
      </button>
    </div>
  );
  const playback = (
    <Panel title="播放">
      <DirectionSegmentedControl
        label="播放"
        value={mode}
        onChange={setMode}
        options={[
          { value: "auto", label: "自動循環" },
          { value: "manual", label: "手動切換" },
        ]}
      />
      {manual}
      <DirectionSegmentedControl
        label="位置更新"
        value={feed}
        onChange={setFeed}
        options={[
          { value: "smooth", label: "連續" },
          { value: "gps", label: "分段（模擬 GPS）" },
        ]}
      />
      <DirectionSegmentedControl
        label="速度"
        value={speed}
        onChange={setSpeed}
        options={[
          { value: "0.25", label: "0.25×" },
          { value: "0.5", label: "0.5×" },
          { value: "1", label: "1×" },
          { value: "2", label: "2×" },
        ]}
      />
    </Panel>
  );
  const ripple = (
    <Panel title="到站外圈擴散">
      <DirectionSegmentedControl label="外圈擴散" value={params.ripple} onChange={(v: Ripple) => set("ripple", v)} options={RIPPLES} />
      <p className="px-1 text-xs leading-[1.6] text-text-secondary">{RIPPLES.find((x) => x.value === params.ripple)!.desc}</p>
      <label className="flex items-center justify-between text-sm text-text-primary">
        保留固定外框
        <input type="checkbox" className="size-4 accent-primary" checked={params.keepRing} onChange={(e) => set("keepRing", e.target.checked)} />
      </label>
      <Sliders sliders={RIPPLE} p={params} set={set} />
    </Panel>
  );
  const depart = (
    <Panel title="開出（去）">
      <label className="flex items-center justify-between text-sm text-text-primary">
        描線速度曲線
        <select className="rounded-md border border-neutral-02 bg-surface px-2 py-1 text-sm" value={params.curve} onChange={(e) => set("curve", e.target.value as Curve)}>
          {CURVES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <Sliders sliders={DEPART} p={params} set={set} />
    </Panel>
  );
  const arrive = (
    <Panel title="抵達（回）">
      <Sliders sliders={ARRIVE} p={params} set={set} />
    </Panel>
  );
  const actions = <Actions p={params} reset={() => setParams(DEFAULTS)} />;
  const legend = <Legend phase={phase} />;

  if (!wide)
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-[560px] select-none flex-col gap-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+12px)]">
        {screen}
        <div className="px-5">{legend}</div>
        {manual && <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+12px)] z-10 mx-4 rounded-full bg-surface/85 p-1.5 shadow-pill backdrop-blur">{manual}</div>}
        <div className="mx-4 grid gap-3">
          {ripple}
          {playback}
          {depart}
          {arrive}
          {actions}
        </div>
      </div>
    );

  return (
    <div className="grid min-h-dvh select-none grid-cols-[minmax(300px,1fr)_auto_minmax(300px,1fr)] items-start gap-8 bg-[#e4e4e4] px-8 py-6">
      {/* 左：看什麼、怎麼播 */}
      <aside className="sticky top-6 -m-2 grid max-h-[calc(100dvh-32px)] p-2 gap-3 overflow-y-auto justify-self-end w-full max-w-[420px]">
        <div className="px-1">
          <h1 className="text-title3 text-text-primary">公車三態動畫示範</h1>
          <p className="mt-1 text-xs leading-[1.6] text-text-secondary">中間是 iPhone 15（393×852）畫面。參數即時生效，會記在這個瀏覽器。</p>
        </div>
        <Panel title="三種狀態">{legend}</Panel>
        {playback}
        {ripple}
      </aside>

      {/* 中：iPhone 15 */}
      <div className="sticky top-6 grid justify-items-center gap-2">
        <div style={{ width: PHONE.w * scale, height: PHONE.h * scale }}>
          <div
            className="relative origin-top-left overflow-hidden rounded-[55px] bg-background shadow-[0_0_0_10px_#1d1d1f,0_0_0_11px_#3a3a3c,0_24px_60px_#00000055]"
            style={{ width: PHONE.w, height: PHONE.h, transform: `scale(${scale})` }}
          >
            {/* 動態島與底部橫條，只是外觀 */}
            <span aria-hidden="true" className="absolute left-1/2 top-[11px] z-20 h-[37px] w-[125px] -translate-x-1/2 rounded-full bg-black" />
            <span aria-hidden="true" className="absolute bottom-2 left-1/2 z-20 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-text-primary/80" />
            <div className="flex h-full flex-col gap-4 overflow-y-auto" style={{ paddingTop: PHONE.top, paddingBottom: PHONE.bottom }}>
              {screen}
            </div>
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs text-text-secondary">
          <input type="checkbox" className="accent-primary" checked={actual} onChange={(e) => setActual(e.target.checked)} />
          實際大小（不縮放）{scale < 1 && `・目前 ${Math.round(scale * 100)}%`}
        </label>
      </div>

      {/* 右：動畫參數 */}
      <aside className="sticky top-6 -m-2 grid max-h-[calc(100dvh-32px)] p-2 w-full max-w-[420px] gap-3 overflow-y-auto">
        {depart}
        {arrive}
        {actions}
      </aside>
    </div>
  );
}

// ── 控制面板的零件 ──

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3 rounded-2xl border border-white bg-surface px-4 py-3.5 shadow-[0_2px_12px_#0000001a]">
      <h2 className="text-sm font-bold text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

function Sliders({ sliders, p, set }: { sliders: Slider[]; p: Params; set: SetParam }) {
  return sliders.map((s) => (
    <label key={s.key} className="grid gap-1">
      <span className="flex items-baseline justify-between gap-2 text-sm text-text-primary">
        <span>
          {s.label}
          {s.hint && <span className="ms-2 text-xs text-text-secondary">{s.hint}</span>}
        </span>
        <span className="shrink-0 text-xs font-medium tnum">
          {p[s.key]}
          {s.unit && ` ${s.unit}`}
        </span>
      </span>
      <input type="range" min={s.min} max={s.max} step={s.step} value={p[s.key]} className="w-full accent-primary" onChange={(e) => set(s.key, Number(e.target.value))} />
    </label>
  ));
}

function Actions({ p, reset }: { p: Params; reset: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(p, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 不能寫剪貼簿時就不提示
    }
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={btn} onClick={reset}>
        恢復預設
      </button>
      <button type="button" className={btn} onClick={copy}>
        {copied ? "已複製" : "複製參數"}
      </button>
    </div>
  );
}

// ── 示範本體 ──

type Model = {
  k: number;
  phase: Phase;
  /** 進入這個狀態後經過的秒數（已乘速度） */
  t: number;
  head: number;
  tail: number;
  /** 抵達那一刻的線尾，收線從這裡開始 */
  tail0: number;
  /** 線頭要追的位置（分段更新用） */
  aim: number;
  /** 收到抵達訊號、正在把線補到站 */
  arriving: boolean;
};

function Demo({ r, mode, feed, speed, p, ctl, onPhase }: { r: Route; mode: Mode; feed: Feed; speed: number; p: Params; ctl: RefObject<Ctl | null>; onPhase: (p: Phase) => void }) {
  const T = r.stops.length - 1;
  const loop = useMemo(() => sideLoop(r, r.stops.map((_, i) => PAD.top + ROW / 2 + i * STEP), RAIL.left, RAIL.right, RAIL.corner), [r]);
  const N = loop.nodes.length;
  const rows = rowsOf(r);

  // React 狀態：停在哪一站、在站或在路上；seq 讓同一站重複抵達時也重新長出來
  const [view, setView] = useState({ k: 0, phase: "stop" as Phase, seq: 0 });
  const m = useRef<Model>({ k: 0, phase: "stop", t: 0, head: 0, tail: 0, tail0: 0, aim: 0, arriving: false });
  const line = useRef<SVGPathElement>(null);
  const live = useRef({ speed, p });
  useLayoutEffect(() => {
    live.current = { speed, p };
  });

  const depart = useCallback(() => {
    const s = m.current;
    if (s.phase !== "stop") return;
    const from = loop.stops[s.k];
    Object.assign(s, { phase: "road", t: 0, head: from, tail: from, aim: from, arriving: false });
    setView((v) => ({ k: s.k, phase: "road", seq: v.seq + 1 }));
  }, [loop]);

  const arrive = useCallback(() => {
    const s = m.current;
    if (s.phase === "road") s.arriving = true;
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const paint = () => {
      const s = m.current;
      const el = line.current;
      if (!el) return;
      // 週期剛好一圈：線尾在起站之前（回到起站時）也能接著畫
      const len = Math.min(loop.total, Math.max(0, s.head - s.tail));
      el.style.strokeDasharray = `${len} ${loop.total - len}`;
      el.style.strokeDashoffset = String(-s.tail);
      // 線很短時跟著長度漸漸出現，圓頭不會在某一格突然冒出一個點
      el.style.opacity = String(clamp01(len / 6));
    };
    const frame = (now: number) => {
      const { speed: sp, p: P } = live.current;
      const dt = (Math.min(now - last, 100) / 1000) * sp;
      last = now;
      const s = m.current;
      s.t += dt;
      if (s.phase === "road") {
        const from = loop.stops[s.k];
        const to = loop.stops[s.k + 1];
        const room = to - from;
        const go = s.t - P.drawDelay / 1000;
        if (s.arriving) {
          s.head = Math.min(to, s.head + (to - s.head) * (1 - Math.exp(-dt / (FINISH / 4))) + (room / FINISH) * dt * 0.2);
          if (to - s.head < 0.5) {
            const k = (s.k + 1) % N;
            // 回到起站：起站和返程終點是同一點，長度從一整圈接回 0
            if (k === 0) Object.assign(s, { head: 0, tail: s.tail - loop.total });
            else s.head = to;
            Object.assign(s, { phase: "stop", k, t: 0, tail0: s.tail, arriving: false });
            setView((v) => ({ k, phase: "stop", seq: v.seq + 1 }));
          }
        } else {
          const cap = mode === "manual" ? MANUAL_CAP : 1;
          const ease = curveOf(P.curve);
          const prog = clamp01(go / P.drive);
          if (feed === "smooth") s.head = from + room * Math.min(cap, ease(prog));
          else {
            // 每隔一段時間才收到新位置，線頭平順地追上去
            const tick = go < 0 ? -1 / GPS_TICKS : Math.floor(prog * GPS_TICKS) / GPS_TICKS;
            s.aim = from + room * Math.min(cap, ease(clamp01(tick + 1 / GPS_TICKS)));
            s.head += (s.aim - s.head) * (1 - Math.exp(-dt / CHASE));
          }
          if (mode === "auto" && go >= P.drive + (feed === "gps" ? CHASE * 2 : 0)) s.arriving = true;
        }
      } else {
        // 在站：線尾收進站裡（線頭已在站心）
        s.tail = s.tail0 + (s.head - s.tail0) * easeOut(clamp01(s.t / (P.retract / 1000)));
        if (mode === "auto" && s.t >= P.dwell) depart();
      }
      paint();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [loop, mode, feed, N, depart]);

  useImperativeHandle(ctl, () => ({ depart, arrive }), [depart, arrive]);
  useEffect(() => onPhase(view.phase), [view.phase, onPhase]);

  const { k, phase } = view;
  // 預計抵達站：在站時是下一站，在路上時是正要去的那站
  const next = (k + 1) % N;
  const [bx, by] = loop.nodes[k % N];
  const ms = (v: number) => `${v / speed}ms`;
  const dotStyle: CSSProperties =
    phase === "stop"
      ? { animationDuration: ms(p.grow), animationDelay: ms(p.growDelay), animationTimingFunction: `cubic-bezier(0.34, ${1 + p.overshoot * 1.2}, 0.64, 1)` }
      : { animationDuration: ms(p.shrink) };

  return (
    <>
      <div className="mx-2.5 numo-card">
        <div className="relative" style={{ padding: `${PAD.top}px ${PAD.x}px ${PAD.bottom}px ${NAME_X}px` }}>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <svg className="absolute inset-0 size-full overflow-visible" fill="none" strokeWidth={4} strokeLinecap="round">
              <path d={loop.d} className="stroke-white" transform="translate(1 1)" />
              <path d={loop.d} className="stroke-placeholder" transform="translate(-.5 -.5)" />
              <path d={loop.d} className="stroke-track" />
              {/* 在路上：這一段標綠 1，從剛離開的站描出去 */}
              <path ref={line} d={loop.d} className="stroke-primary" strokeWidth={p.lineWidth} style={{ opacity: 0 }} />
            </svg>
            {loop.nodes.map(([x, y], i) => (
              <span key={i} className="absolute z-[1]" style={{ left: x - DOT / 2, top: y - DOT / 2, width: DOT, height: DOT }}>
                <StopDot className="absolute inset-0" />
                {/* 預計抵達：淡綠淡入；變成「在站」時在綠點下面淡出 */}
                <span
                  className="absolute inset-0 rounded-full bg-primary-light shadow-[0_0_8px_var(--color-primary-light)] transition-opacity ease-out"
                  style={
                    i === next
                      ? { opacity: 1, transitionDuration: ms(p.paleFade), transitionDelay: ms(p.paleDelay) }
                      : { opacity: 0, transitionDuration: ms(300), transitionDelay: ms(p.growDelay + 180) }
                  }
                />
              </span>
            ))}
            {/* 在站：綠點從站心長出來；開出時縮回站裡 */}
            <span key={view.seq} className="absolute z-[2] block size-0" style={{ transform: `translate(${bx}px, ${by}px)` }}>
              <span className="absolute block -translate-x-1/2 -translate-y-1/2">
                {phase === "stop" && p.ripple !== "none" && <Ripples p={p} speed={speed} />}
                <span className={cn("relative block", phase === "stop" ? "anim-grow" : "anim-shrink")} style={{ ...dotStyle, width: CAR, height: CAR }}>
                  {p.keepRing && <span className="stop-ring absolute -inset-[5px] rounded-full" />}
                  <span className="stop-core absolute inset-0 rounded-full" />
                </span>
              </span>
            </span>
          </div>
          <ol role="list" aria-label="停靠站">
            {r.stops.map((name, i) => {
              const here = phase === "stop" && rows[k] === i;
              const soon = rows[next] === i;
              return (
                <li key={name} className="relative" style={{ height: i < T ? STEP : ROW }}>
                  <div className="flex flex-col justify-center" style={{ height: ROW }}>
                    <span className={cn("text-base text-text-primary", here ? "font-bold" : "font-medium")}>{name}</span>
                    <span className="sr-only">{here ? "公車在站" : soon ? "預計抵達" : ""}</span>
                  </div>
                  {i < T && <div aria-hidden="true" className="numo-divider absolute inset-x-0" style={{ top: ROW + 2 }} />}
                </li>
              );
            })}
          </ol>
        </div>
      </div>

    </>
  );
}

/**
 * 到站外圈擴散：一圈和固定外框同樣的綠線，從綠點往外擴大並淡出。
 *   once   到站擴散一次
 *   pulse  停在站上時每隔 rippleGap 擴散一次
 *   double 到站時兩圈先後擴散
 * 綠點長到一半才開始，看起來是綠點長出來時推出去的波。
 */
function Ripples({ p, speed }: { p: Params; speed: number }) {
  const a = useRef<HTMLSpanElement>(null);
  const b = useRef<HTMLSpanElement>(null);
  // 只在這次到站開始時讀一次參數：擴散途中調參數不會讓動畫重頭來
  const [start] = useState({ p, speed });
  useLayoutEffect(() => {
    const { p: P, speed: sp } = start;
    const dur = P.rippleDur / sp;
    const delay = (P.growDelay + P.grow * 0.4) / sp;
    const big = `translate(-50%, -50%) scale(${P.rippleScale})`;
    const small = "translate(-50%, -50%) scale(1)";
    const anims: Animation[] = [];
    const run = (el: HTMLElement | null, extra: number) => {
      if (!el) return;
      if (P.ripple === "pulse") {
        const gap = Math.max(P.rippleGap, P.rippleDur) / sp;
        anims.push(
          el.animate(
            [
              { transform: small, opacity: 0.7 },
              { transform: big, opacity: 0, offset: dur / gap },
              { transform: big, opacity: 0 },
            ],
            { duration: gap, delay: delay + extra, iterations: Infinity },
          ),
        );
      } else
        anims.push(
          el.animate(
            [
              { transform: small, opacity: 0.7 },
              { transform: big, opacity: 0 },
            ],
            { duration: dur, delay: delay + extra, easing: "cubic-bezier(.2,.6,.3,1)" },
          ),
        );
    };
    run(a.current, 0);
    if (P.ripple === "double") run(b.current, dur * 0.35);
    return () => anims.forEach((x) => x.cancel());
  }, [start]);
  const ring = "absolute left-1/2 top-1/2 block rounded-full opacity-0 shadow-[0_0_0_2px_var(--figma-primary)]";
  const size = { width: CAR + 10, height: CAR + 10 };
  return (
    <>
      <span ref={a} className={ring} style={size} />
      {start.p.ripple === "double" && <span ref={b} className={ring} style={size} />}
    </>
  );
}

const btn = "h-11 rounded-full border border-white bg-surface text-sm font-medium text-text-primary shadow-pill transition-opacity disabled:opacity-40";

/** 圖例：目前畫面上出現的狀態亮起來 */
function Legend({ phase }: { phase: Phase }) {
  const item = (on: boolean, swatch: CSSProperties | string, label: string, desc: string) => (
    <li className={cn("flex items-center gap-3 transition-opacity duration-300", on ? "opacity-100" : "opacity-40")}>
      {typeof swatch === "string" ? <span className={swatch} /> : <span className="block h-1 w-6 rounded-full" style={swatch} />}
      <span className="text-sm leading-[1.4] text-text-primary">
        <b className="font-bold">{label}</b>
        <span className="ms-2 text-xs text-text-secondary">{desc}</span>
      </span>
    </li>
  );
  return (
    <ul className="grid gap-2.5" aria-label="圖例">
      {item(phase === "stop", "stop-core mx-1 block size-4 rounded-full", "在站", "停靠綠點；抵達時從站點長出")}
      {item(phase === "road", { background: "var(--figma-primary)" }, "在路上", "這一段標綠，像描線一樣畫出去")}
      {item(true, "mx-1 block size-4 rounded-full bg-primary-light shadow-[0_0_8px_var(--color-primary-light)]", "預計抵達", "淡綠，有下一站時淡入")}
    </ul>
  );
}
