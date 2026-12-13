// 三態動畫示範頁（anim-demo.html）：只看公車在環線上的三種狀態和它們之間的銜接，不接即時資料。
//
// 三種狀態
//   在站     車停在某一站：沿用現行的停靠綠點（StopGlow，綠 1 光暈＋外框）
//   在路上   車在兩站之間：只把這一段路線標成綠 1，不另外畫車
//   預計抵達 車接下來要到的站：站點亮成現行的淡綠（綠 2，同「進站中」的站點）
//
// 銜接
//   收到抵達訊號 → 綠點從抵達站「長出來」；身後那段綠線同時收進站裡
//   有了下一站   → 下一站的淡綠簡單淡入（上一個預計抵達站的淡綠在綠點下面淡出）
//   在路上       → 綠線從剛離開的站描出去，線頭就是車的位置（像描線條）；綠點縮回站裡
//
// 畫面只由兩個東西決定：React 狀態（停在哪站、在不在路上）負責綠點與淡綠，
// requestAnimationFrame 每格畫綠線（線頭 head、線尾 tail，都是沿環線的長度）。
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import busIcon from "@/assets/bus/bus.svg";
import { BUS_DATA, type Route } from "@/data";
import { cn } from "@/lib/utils";
import { StopGlow } from "@/components/bus/BusMarker";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { rowsOf, sideLoop } from "@/components/bus/loop";
import { ROW, StopDot } from "@/components/bus/StationListWithProgress";

// ── 版面：和環線路線圖（LoopMap 的 side 版型）同一組數值 ──
const STEP = 64;
const PAD = { x: 16, top: 20, bottom: 16 };
const RAIL = { left: 22, right: 84, corner: 22 };
const NAME_X = 106;
const DOT = 20;
const CAR = 24;

// ── 時間（秒，1 倍速） ──
/** 自動播放時在站停多久 */
const DWELL = 2.6;
/** 兩站之間開多久 */
const DRIVE = 4.2;
/** 抵達時綠線收進站裡 */
const RETRACT = 0.45;
/** 手動模式沒收到抵達訊號前，線頭最多畫到這段的多少（車不會自己進站） */
const MANUAL_CAP = 0.9;
/** 分段更新（模擬每 5 秒一筆 GPS）：一段路分幾次更新 */
const GPS_TICKS = 3;
/** 線頭追上新位置的時間常數 */
const CHASE = 0.35;
/** 抵達訊號來時線還沒畫到站：快速補完 */
const FINISH = 0.25;

type Phase = "stop" | "road";
type Mode = "auto" | "manual";
type Feed = "smooth" | "gps";

const ROUTES = BUS_DATA.weekday;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function AnimDemo() {
  const [no, setNo] = useState("2");
  const [mode, setMode] = useState<Mode>("auto");
  const [feed, setFeed] = useState<Feed>("smooth");
  const [speed, setSpeed] = useState("1");
  const r = ROUTES.find((x) => x.no === no)!;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] select-none flex-col gap-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+12px)]">
      <header className="px-5">
        <h1 className="text-title3 text-text-primary">公車三態動畫示範</h1>
        <p className="mt-1 text-xs leading-[1.6] text-text-secondary">示範用，不接即時資料。在站、在路上、預計抵達三種狀態與它們之間的銜接。</p>
      </header>
      <div className="px-4">
        <DirectionSegmentedControl
          label="路線"
          value={no}
          onChange={setNo}
          options={ROUTES.map((x) => ({ value: x.no, label: `${x.no} 路` }))}
        />
      </div>
      {/* 換路線、換模式時整張重來 */}
      <Demo key={`${no}-${mode}-${feed}`} r={r} mode={mode} feed={feed} speed={Number(speed)} />
      <section aria-label="播放設定" className="mx-4 grid gap-3 rounded-lg border border-dashed border-neutral-02 p-4">
        <DirectionSegmentedControl
          label="播放"
          value={mode}
          onChange={setMode}
          options={[
            { value: "auto", label: "自動循環" },
            { value: "manual", label: "手動切換" },
          ]}
        />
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
      </section>
    </div>
  );
}

type Model = {
  k: number;
  phase: Phase;
  /** 進入這個狀態後經過的秒數（已乘速度） */
  t: number;
  head: number;
  tail: number;
  /** 線頭要追的位置（分段更新用） */
  aim: number;
  /** 收到抵達訊號、正在把線補到站 */
  arriving: boolean;
};

function Demo({ r, mode, feed, speed }: { r: Route; mode: Mode; feed: Feed; speed: number }) {
  const T = r.stops.length - 1;
  const loop = useMemo(() => sideLoop(r, r.stops.map((_, i) => PAD.top + ROW / 2 + i * STEP), RAIL.left, RAIL.right, RAIL.corner), [r]);
  const N = loop.nodes.length;
  const rows = rowsOf(r);

  // React 狀態：停在哪一站、在站或在路上；seq 讓同一站重複抵達時也重新長出來
  const [view, setView] = useState({ k: 0, phase: "stop" as Phase, seq: 0 });
  const m = useRef<Model>({ k: 0, phase: "stop", t: 0, head: 0, tail: 0, aim: 0, arriving: false });
  const line = useRef<SVGPathElement>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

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
      const len = s.head - s.tail;
      // 週期剛好一圈：線尾在起站之前（回到起站時）也能接著畫
      const l = Math.min(loop.total, Math.max(0, len));
      el.style.strokeDasharray = `${l} ${loop.total - l}`;
      el.style.strokeDashoffset = String(-s.tail);
      // 線很短時跟著長度漸漸出現，圓頭不會在某一格突然冒出一個點
      el.style.opacity = String(Math.min(1, Math.max(0, len / 6)));
    };
    const frame = (now: number) => {
      const dt = (Math.min(now - last, 100) / 1000) * speedRef.current;
      last = now;
      const s = m.current;
      s.t += dt;
      if (s.phase === "road") {
        const from = loop.stops[s.k];
        const to = loop.stops[s.k + 1];
        const room = to - from;
        if (s.arriving) {
          // 線還沒畫到站：快速補完，到站就換成「在站」
          s.head = Math.min(to, s.head + (to - s.head) * (1 - Math.exp(-dt / (FINISH / 4))) + (room / FINISH) * dt * 0.2);
          if (to - s.head < 0.5) {
            const k = (s.k + 1) % N;
            // 回到起站：起站和返程終點是同一點，長度從一整圈接回 0
            if (k === 0) Object.assign(s, { head: 0, tail: s.tail - loop.total });
            else s.head = to;
            Object.assign(s, { phase: "stop", k, t: 0, arriving: false });
            setView((v) => ({ k, phase: "stop", seq: v.seq + 1 }));
          }
        } else {
          const cap = mode === "manual" ? MANUAL_CAP : 1;
          const p = Math.min(cap, s.t / DRIVE);
          if (feed === "smooth") s.head = from + room * ease(p);
          else {
            // 每隔一段時間才收到新位置，線頭平順地追上去
            const tick = Math.floor((s.t / DRIVE) * GPS_TICKS) / GPS_TICKS;
            s.aim = from + room * Math.min(cap, ease(Math.min(1, tick + 1 / GPS_TICKS)));
            s.head += (s.aim - s.head) * (1 - Math.exp(-dt / CHASE));
          }
          if (mode === "auto" && s.t >= DRIVE + (feed === "gps" ? CHASE * 2 : 0)) s.arriving = true;
        }
      } else {
        // 在站：線尾收進站裡（線頭已在站心）
        if (s.tail < s.head) s.tail = Math.min(s.head, s.tail + Math.max((s.head - s.tail) * (dt / RETRACT) * 3, (dt / RETRACT) * 20));
        if (mode === "auto" && s.t >= DWELL) {
          depart();
        }
      }
      paint();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [loop, mode, feed, N, depart]);

  const { k, phase } = view;
  // 預計抵達站：在站時是下一站，在路上時是正要去的那站
  const next = (k + 1) % N;
  const at = (node: number) => loop.nodes[node % N];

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
              <path ref={line} d={loop.d} className="stroke-primary" style={{ opacity: 0 }} />
            </svg>
            {loop.nodes.map(([x, y], i) => (
              <span key={i} className="absolute z-[1]" style={{ left: x - DOT / 2, top: y - DOT / 2, width: DOT, height: DOT }}>
                <StopDot className="absolute inset-0" />
                {/* 預計抵達：淡綠淡入；變成「在站」時在綠點下面淡出 */}
                <span
                  className="anim-pale absolute inset-0 rounded-full bg-primary-light shadow-[0_0_8px_var(--color-primary-light)]"
                  style={{ opacity: i === next ? 1 : 0, transitionDelay: i === next ? "0ms" : "180ms" }}
                />
              </span>
            ))}
            {/* 在站：綠點從站心長出來；開出時縮回站裡 */}
            <span key={`${view.seq}`} className="absolute z-[2] block size-0" style={{ transform: `translate(${at(k)[0]}px, ${at(k)[1]}px)` }}>
              <span className={cn("absolute block -translate-x-1/2 -translate-y-1/2")}>
                <span className={cn("block", phase === "stop" ? "anim-grow" : "anim-shrink")}>
                  <StopGlow size={CAR}>
                    <img src={busIcon} alt="" width={12.5} height={12.5} />
                  </StopGlow>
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
                    <span className={cn("text-base text-text-primary transition-[font-weight]", here ? "font-bold" : "font-medium")}>{name}</span>
                    <span className="sr-only">{here ? "公車在站" : soon ? "預計抵達" : ""}</span>
                  </div>
                  {i < T && <div aria-hidden="true" className="numo-divider absolute inset-x-0" style={{ top: ROW + 2 }} />}
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <Legend phase={phase} />

      {mode === "manual" && (
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+12px)] z-10 mx-4 grid grid-cols-2 gap-2 rounded-full bg-surface/85 p-1.5 shadow-pill backdrop-blur">
          <button type="button" className={btn} disabled={phase !== "stop"} onClick={depart}>
            開出（在路上）
          </button>
          <button type="button" className={btn} disabled={phase !== "road"} onClick={arrive}>
            收到抵達訊號
          </button>
        </div>
      )}
    </>
  );
}

const btn =
  "h-11 rounded-full border border-white bg-surface text-sm font-medium text-text-primary shadow-pill transition-opacity disabled:opacity-40";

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
    <ul className="grid gap-2.5 px-5" aria-label="圖例">
      {item(phase === "stop", "stop-core block size-4 rounded-full mx-1", "在站", "停靠綠點；抵達時從站點長出")}
      {item(phase === "road", { background: "var(--figma-primary)" }, "在路上", "這一段標綠，像描線一樣畫出去")}
      {item(true, "block size-4 rounded-full mx-1 bg-primary-light shadow-[0_0_8px_var(--color-primary-light)]", "預計抵達", "淡綠，有下一站時淡入")}
    </ul>
  );
}
