// 環線路線圖：一條路線畫成一圈，去程、返程同時看得到，車折返時不會從畫面上消失。
//   side（側邊環線＋清單）：左邊是環線，右邊每站一列，和 Figma stationListWithProgress 同一種列
//   clip（水平迴紋針）：環線橫放，下方每台車一列
// 站點、藍點、膠囊、分隔線都是既有元件，這裡只新增環線本身（計算在 loop.ts）。
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import busIcon from "@/assets/bus/bus.svg";
import type { Route } from "@/data";
import { cn } from "@/lib/utils";
import { ArrivalSlot, type Arrival } from "./ArrivalStatus";
import { StopGlow, useCars } from "./BusMarker";
import { TAG_GAP } from "./BusTypeIndicator";
import { clipLoop, loopSpots, rowMarks, rowsOf, sideLoop, type Loop } from "./loop";
import { FADE, SWAP_OUT } from "./motion";
import { TUNING } from "./tuning";
import { spread } from "./Ripple";
import { useLegEvents, useLegPlayer, type Pose as LegPose } from "./timeline";
import { MARK_TEXT, dirLabel, marksOf, type Mark } from "./realtime";
import { ARRIVAL, ROW, StopDot, type Departure } from "./StationListWithProgress";
import { progressOf, type Car } from "./track";
import type { RouteVehicles } from "./vehicles";

export type LoopView = "side" | "clip";

type Props = {
  r: Route;
  v: RouteVehicles;
  /** 有沒有即時資料（沒有時車的消失不能說是開走） */
  known: boolean;
  departure: Departure;
  /** 行政大樓的排隊位置；沒有營運時不給 */
  queue?: string;
  view: LoopView;
};

const CAR = 24; // 車的直徑
const DOT = 20; // 站點直徑（Figma StationRow 的 Stop dot）
const DOT_SM = 14; // 站點直徑（Figma StationDot），站距窄的時候用

export function LoopMap({ view, ...p }: Props) {
  const spots = loopSpots(p.r, p.v);
  const N = p.r.stops.length + p.r.down.length - 2;
  const cars = useCars(spots, N, p.known, true);
  const marks = marksOf(N + 1, spots);
  return view === "side" ? <SideLoop {...p} cars={cars} marks={marks} /> : <ClipLoop {...p} cars={cars} marks={marks} />;
}

type ViewProps = Omit<Props, "view" | "known" | "v"> & { cars: Car[]; marks: (Mark | undefined)[] };

/** 車往哪個方向開：離開第 node 站之後（折返站以後都是往行政大樓） */
const heading = (r: Route, node: number) => dirLabel(r, node < r.stops.length - 1 ? "up" : "down");

// ── 側邊環線＋清單 ──

const STEP = 64; // 相鄰兩列的距離：列高 58 照 Figma，列間縮到 6，九站的 2 路才能一個畫面看完
const PAD = { x: 16, top: 20, bottom: 16 };
const RAIL = { left: 22, right: 84, corner: 22 };
const BADGE = { x: 8, w: 16 }; // 台數圓牌：左緣離車的中心多遠、寬度（下方 LoopCar）
const NAME_X = RAIL.right + BADGE.x + BADGE.w + TAG_GAP;

function SideLoop({ r, departure, queue, cars, marks }: ViewProps) {
  const T = r.stops.length - 1;
  const ys = r.stops.map((_, i) => PAD.top + ROW / 2 + i * STEP);
  const loop = sideLoop(r, ys, RAIL.left, RAIL.right, RAIL.corner);
  const rows = rowMarks(r, marks);
  const dep = `${departure.big}${departure.small ?? ""}`;
  return (
    <div className="relative" style={{ padding: `${PAD.top}px ${PAD.x}px ${PAD.bottom}px ${NAME_X}px` }}>
      <Track loop={loop} T={T} marks={marks} cars={cars} dot={DOT} />
      <DirHint y={ys[1] + STEP / 2} />
      <ol role="list" aria-label="停靠站與即時位置">
        {r.stops.map((name, i) => {
          const at = rows[i];
          // 行政大樓平常寫排隊位置；返程的車占用膠囊時，發車時間改寫在站名下方
          const first = at && at.node > 0 ? dep : queue && `排${queue}`;
          const sub = i === 0 ? first : at && (at.node === T && at.mark === "stop" ? "折返往行政大樓" : heading(r, at.node - 1));
          return (
            <li key={name} className="relative" style={{ height: i < T ? STEP : ROW }}>
              <Row
                name={name}
                sub={sub}
                note={i === T ? "（折返站）" : undefined}
                value={at ? arrivalOf(at.mark) : i === 0 ? { tone: "idle", ...departure } : null}
              />
              {i < T && <div aria-hidden="true" className="numo-divider absolute inset-x-0" style={{ top: ROW + 2 }} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** 兩條軌道各自的方向，寫在環線裡面 */
function DirHint({ y }: { y: number }) {
  const item = "absolute -translate-x-1/2 -translate-y-1/2 text-center text-xs font-medium leading-[1.25] text-text-secondary";
  return (
    <div aria-hidden="true">
      <span className={item} style={{ left: RAIL.left + 19, top: y }}>
        去<br />↓
      </span>
      <span className={item} style={{ left: RAIL.right - 19, top: y }}>
        ↑<br />返
      </span>
    </div>
  );
}

// ── 水平迴紋針 ──

function ClipLoop({ r, departure, queue, cars, marks }: ViewProps) {
  const [box, width] = useWidth();
  const T = r.stops.length - 1;
  const corner = 24;
  const xL = PAD.x + 12;
  const longest = Math.max(...r.stops.map((s) => s.length));
  // 站名橫排時，兩端的站要離軌道半個站名寬，字才不會壓到線；放不下就直排
  const wide = xL + 12 + longest * 7;
  const vertical = (width - 2 * wide) / T < longest * 14 + 12;
  const x0 = vertical ? xL + corner : wide;
  const step = (width - 2 * x0) / T;
  const dot = vertical ? DOT_SM : DOT;
  const top = PAD.top + 14;
  const bot = top + (vertical ? longest * 15 + 34 : 68);
  const xs = r.stops.map((_, i) => x0 + i * step);
  const rows = rowMarks(r, marks);
  const loop = width > 0 && clipLoop(r, xs, top, bot, xL, width - xL, corner);
  return (
    <div ref={box}>
      <div aria-hidden="true" className="relative" style={{ height: bot + 46 }}>
        {loop && <Track loop={loop} T={T} marks={marks} cars={cars} dot={dot} />}
        {loop &&
          r.stops.map((name, i) => (
            <span
              key={name}
              className={cn(
                "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-sm leading-none text-text-primary",
                rows[i]?.mark === "stop" ? "font-bold" : "font-medium",
              )}
              style={{ left: xs[i], top: (top + bot) / 2, writingMode: vertical ? "vertical-rl" : undefined }}
            >
              {name}
            </span>
          ))}
        <p className="absolute inset-x-4 text-center text-xs text-text-secondary" style={{ top: bot + 20 }}>
          上排{dirLabel(r, "up")} →　下排{dirLabel(r, "down")} ←
        </p>
      </div>
      <ol role="list" aria-label="發車時間與即時位置" style={{ padding: `0 ${PAD.x}px ${PAD.bottom - 6}px` }}>
        <li>
          <div aria-hidden="true" className="numo-divider" />
          <Row name={r.stops[0]} sub={queue && `排${queue}`} value={{ tone: "idle", ...departure }} />
        </li>
        {cars.map((c) => {
          const stop = (p: number) => r.stops[[...rowsOf(r), 0][p]];
          const end = c.at === r.stops.length + r.down.length - 2;
          const leg = c.at < T ? "去程" : c.onStop && c.at === T ? "折返" : "返程";
          const sub = c.onStop ? (end ? "返程終點" : `${leg}・下一站${stop(c.at + 1)}`) : `${leg}・剛離開${stop(c.at)}`;
          const mark: Mark = c.onStop ? "stop" : "soon";
          return (
            <li
              key={c.key}
              aria-hidden={!!c.exit}
              className="overflow-clip transition-[height,opacity] [overflow-clip-margin:20px] starting:h-0 starting:opacity-0 motion-reduce:transition-none"
              style={{ height: c.exit ? 0 : ROW + 2, opacity: c.exit ? 0 : 1, transitionDuration: `${FADE}ms` }}
            >
              <div aria-hidden="true" className="numo-divider" />
              <Row name={stop(c.onStop ? c.at : c.at + 1)} sub={sub} value={arrivalOf(mark)} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setW(el.clientWidth);
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

// ── 共用 ──

// 環線上車、站點、膠囊、文字在同一刻換：不再各自延遲，避免車已到、字還沒換（或反過來）
const arrivalOf = (mark: Mark): Arrival => ({ tone: ARRIVAL[mark], big: MARK_TEXT[mark], sr: "公車" });

/** 一列：站名、站名下的小字、狀態膠囊。小字出現時站名往上讓位，不是跳上去；換字時舊字淡出、新字同時淡入 */
function Row({ name, sub, note, value }: { name: string; sub?: string; note?: string; value: Arrival | null }) {
  // 小字收起來的過程中保留最後的內容
  const [last, setLast] = useState(sub);
  if (sub && sub !== last) setLast(sub);
  const move = { transitionDuration: `${FADE}ms` };
  return (
    <div className="flex items-center justify-between gap-1" style={{ height: ROW }}>
      <span className="relative grid min-w-0 flex-1 leading-[1.5]">
        <FadeText
          text={name}
          className={cn("text-base font-bold text-text-primary transition-transform motion-reduce:transition-none", sub && "-translate-y-[9px]")}
          style={move}
        />
        {note && <span className="sr-only">{note}</span>}
        <FadeText
          text={sub ?? last ?? ""}
          hidden={!sub}
          className={cn("absolute inset-x-0 top-[15px] text-xs leading-[1.5] text-text-secondary transition-opacity tnum motion-reduce:transition-none", !sub && "opacity-0")}
          style={move}
        />
      </span>
      <ArrivalSlot value={value} />
    </div>
  );
}

/**
 * 會換字的一段文字：舊字和新字疊在同一格，舊字淡出的同時新字淡入，不會有一格是空白，也不會直接跳成另一個字。
 * 每次換字都用新的 key，兩個元素各自從頭播，不會因為元素被搬動而中斷在不透明度 0。
 */
function FadeText({ text, hidden, className, style }: { text: string; hidden?: boolean; className?: string; style?: CSSProperties }) {
  const [s, set] = useState({ cur: text, old: undefined as string | undefined, n: 0 });
  if (s.cur !== text) set({ cur: text, old: s.cur, n: s.n + 1 });
  const cell = "col-start-1 row-start-1 truncate";
  return (
    <span aria-hidden={hidden || undefined} className={cn("grid", className)} style={style}>
      {s.old !== undefined && (
        <span key={`o${s.n}`} aria-hidden="true" className={cn(cell, "swap-out")} style={SWAP_OUT}>
          {s.old}
        </span>
      )}
      <span key={`c${s.n}`} className={cn(cell, s.n > 0 && "swap-in")} style={{ animationDuration: `${FADE}ms` }}>
        {s.cur}
      </span>
    </span>
  );
}

/** 環線本身：軌道、站點、車 */
function Track({ loop, T, marks, cars, dot }: { loop: Loop; T: number; marks: (Mark | undefined)[]; cars: Car[]; dot: number }) {
  const N = loop.nodes.length;
  const seen = new Set<number>();
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <svg className="absolute inset-0 size-full overflow-visible" fill="none" strokeWidth={4}>
        {/* 內凹的軌道：底色線，上緣壓一道暗、下緣留一道亮（同 shadow-dimple 的光源） */}
        <path d={loop.d} className="stroke-white" transform="translate(1 1)" />
        <path d={loop.d} className="stroke-placeholder" transform="translate(-.5 -.5)" />
        <path d={loop.d} className="stroke-track" />
      </svg>
      {cars.map((c) => {
        // 同一位置有好幾台時，只由其中一台標數量
        const p = progressOf(c) % N;
        const n = c.exit || seen.has(p) ? 0 : cars.filter((o) => !o.exit && progressOf(o) % N === p).length;
        if (!c.exit) seen.add(p);
        return <LoopCar key={c.key} car={c} loop={loop} T={T} badge={n} />;
      })}
      {loop.nodes.map(([x, y], k) => {
        // 起站和返程終點是同一個點
        const mark = k === 0 && marks[N] !== undefined && marks[0] !== "stop" ? marks[N] : marks[k];
        return <StopDot key={k} mark={mark} className="absolute z-[1]" style={{ left: x - DOT / 2, top: y - DOT / 2, scale: dot / DOT }} />;
      })}
    </div>
  );
}

/**
 * 環線上的一台車：和直線軸同一套時間線（timeline.ts）。藍點在站上，離站時縮回、藍線沿環線畫向下一站，到站時藍點長出、外圈擴散一次、藍線收回。
 * 位置是沿著這一圈的長度；起站和返程終點是同一點（長度 total 與 0），跨過去時照常接著畫。
 */
function LoopCar({ car, loop, badge }: { car: Car; loop: Loop; T: number; badge: number }) {
  const trail = useRef<SVGPathElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const ring = useRef<SVGGElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  // 台數歸零時數字還在，淡出的過程不會變成空白
  const lastBadge = useRef(badge);
  if (badge > 1) lastBadge.current = badge;
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const seen = useRef(0);

  const paint = useCallback((p: LegPose) => {
    const L = loopRef.current;
    const tail = ((p.tail % L.total) + L.total) % L.total;
    if (trail.current) {
      trail.current.style.strokeDasharray = `${Math.max(0, p.head - p.tail)} ${L.total * 2}`;
      trail.current.style.strokeDashoffset = String(-tail);
      trail.current.style.opacity = String(p.line);
    }
    const [x, y] = L.at(p.dotAt);
    if (body.current) body.current.style.transform = `translate(${x}px, ${y}px)`;
    if (dot.current) {
      dot.current.style.transform = `translate(-50%, -50%) scale(${p.dot})`;
      dot.current.style.opacity = p.dot > 0 ? "1" : "0";
    }
    if (ring.current) ring.current.style.opacity = p.dot > 0 && p.line === 0 ? "1" : "0";
    if (p.seq !== seen.current) {
      seen.current = p.seq;
      if (dot.current && p.seq > 0) spread(dot.current, TUNING.growDelay + TUNING.grow * 0.4, CAR * 1.64);
    }
  }, []);

  // 第 i 站的位置；i 超過最後一站（返程終點）時接著繞回起站，長度接在一圈之後
  const pos = useCallback((i: number) => {
    const L = loopRef.current;
    const n = L.stops.length - 1;
    return i <= n ? L.stops[i] : L.total + L.stops[i - n];
  }, []);
  const player = useLegPlayer(pos(car.at), paint);
  useLegEvents(player, car, pos);

  useLayoutEffect(() => {
    if (wrap.current) {
      wrap.current.style.transitionDuration = `${FADE}ms`;
      wrap.current.style.opacity = car.exit ? "0" : "1";
    }
  }, [car.exit]);

  return (
    <span ref={wrap} className="absolute inset-0 transition-opacity motion-reduce:transition-none">
      <svg className="absolute inset-0 size-full overflow-visible" fill="none" strokeWidth={TUNING.lineWidth}>
        <path ref={trail} d={loop.d} className="stroke-vehicle" style={{ opacity: 0 }} />
      </svg>
      <span ref={body} className="absolute left-0 top-0 z-[2] block size-0">
        <span ref={dot} className="absolute block" style={{ opacity: 0 }}>
          <StopGlow ring={ring} size={CAR}>
            <img src={busIcon} alt="" width={12.5} height={12.5} />
          </StopGlow>
        </span>
        {lastBadge.current > 1 && (
          <span
            className={cn("absolute -top-5 grid min-w-4 place-items-center rounded-full bg-text-primary px-1 text-[10px] font-bold leading-4 text-surface transition-opacity duration-300 tnum", badge < 2 && "opacity-0")}
            style={{ left: BADGE.x }}
          >
            {lastBadge.current}
          </span>
        )}
      </span>
    </span>
  );
}
