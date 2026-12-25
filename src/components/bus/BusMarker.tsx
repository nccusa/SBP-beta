// 路線軸上的車。一台車＝一顆從頭到尾同一個元素的藍點，首頁路線圖、路線頁、介紹頁共用。
//   停靠：藍點在站上，有脈動
//   離站：同一顆點離開那一站往前走，身後的藍線連回剛離開的站
//   行駛：點依 GPS 往前滑，線跟著變長
//   進站：點滑進下一站，線收進車裡，脈動開始
//   出現與消失的位置見 track.ts（起站開進來、終點開出去、訊號中斷原地淡出）
// 畫面完全由 head（車）、tail（線尾）、a（在不在）三個值決定，每一格都能從當下接到新目標。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";
import { TAG_DOCK } from "./BusTypeIndicator";
import { useDark } from "@/theme";
import { ensureGlowDefs } from "./glowDefs";
import { TUNING } from "./tuning";
import { spread } from "./Ripple";
import { useLegEvents, useLegPlayer, type Pose as LegPose } from "./timeline";
import { EXIT_MS, FADE, GLIDE_FIRST, GLIDE_MAX, GLIDE_MIN, GLIDE_SLACK, atRest, frameTime, glideStep, onFrame, prefersReducedMotion, step, type Spring } from "./motion";
import type { BusSpot } from "./realtime";
import { progressOf, trackCars, type Car } from "./track";

const GLOW = 16; // 藍點直徑，蓋滿 14px 的站點

/**
 * 停靠藍點：照 Figma realtimeBusState（Location=station, Status=in）的 SVG 畫：柔光是 SVG，藍點是 CSS（.stop-dot）。
 * 顏色用 --vehicle（Figma 原稿是綠 #81EDB9），帶新擬態的凸起陰影與內陰影；外面兩圈半透明的柔光（白→藍的放射漸層、30% 不透明、微模糊），
 * 取代原本的實線外框。座標照 Figma：藍點半徑 10，柔光半徑 13.2、16.4；整張圖依 size 等比縮放。
 * ring 只包柔光：停靠時亮、行駛時熄（不透明度由時間線控制）。
 */
const VIEW = 28; // 半邊的可視範圍（Figma 單位）：柔光加陰影最遠約 26，留一點不讓陰影被切掉
export function StopGlow({ className, ring, size = GLOW, children }: { className?: string; ring?: Ref<SVGGElement>; size?: number; children?: ReactNode }) {
  useLayoutEffect(ensureGlowDefs, []);
  // 深色：淺色版的濾鏡靠左上的大片白光做凸起感，在深色底上會變成一團灰霧；改用深色底稿的做法（只有內陰影＋深色落影）
  const dark = useDark();
  const box = (size / 20) * VIEW * 2;
  return (
    <span className={cn("relative block", className)} style={{ width: size, height: size }}>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible"
        width={box}
        height={box}
        viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
        fill="none"
      >
        {/* 柔光（外圈）：停靠時才亮 */}
        <g ref={ring} style={TUNING.keepRing ? undefined : { display: "none" }}>
          {/* 深色：柔光改成藍色、不帶白色外光，像底稿裡藍色元件旁的淡淡藍暈 */}
          <circle r="16.4" fill={`url(#glow-g1${dark ? "-dark" : ""})`} fillOpacity={dark ? 0.16 : 0.3} filter={dark ? undefined : "url(#glow-h)"} />
          <circle r="13.2" fill={`url(#glow-g2${dark ? "-dark" : ""})`} fillOpacity={dark ? 0.18 : 0.3} />
        </g>
      </svg>
      {/* 藍點本身用 CSS 陰影，不用 SVG 濾鏡：濾鏡是點陣圖，在 iPhone 上放大會看到鋸齒邊 */}
      <span aria-hidden="true" className="stop-dot absolute inset-0 rounded-full" style={{ "--u": `${size / 20}px` } as CSSProperties} />
      {children && <span className="absolute inset-0 grid place-items-center">{children}</span>}
    </span>
  );
}

/** 依每次的資料回傳帶固定 key 的車；離開的車多留一下把離場演完 */
export function useCars(spots: BusSpot[], last: number, known: boolean, loop = false): Car[] {
  const seq = useRef(0);
  const prev = useRef<{ cars: Car[]; known: boolean } | null>(null);
  const sig = spots.map((s) => `${s.id}:${s.at}${s.onStop ? "s" : "m"}${s.f ?? ""}`).join(",");
  const res = useMemo(() => {
    const p = prev.current;
    const r = trackCars(p?.cars ?? [], spots, last, !!p?.known && known, () => ++seq.current, loop);
    // 畫面剛打開時車本來就在那裡，不演出現
    return p ? r : { ...r, cur: r.cur.map((c) => ({ ...c, enter: undefined })) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, last, known, loop]);
  const [leaving, setLeaving] = useState<Car[]>([]);
  /** 這一批離開的車已經放進 leaving：之後由計時器拿掉 */
  const handed = useRef<Car[] | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useLayoutEffect(() => {
    prev.current = { cars: res.cur, known };
    if (!res.gone.length) return;
    handed.current = res.gone;
    const keys = new Set(res.gone.map((g) => g.key));
    setLeaving((l) => [...l, ...res.gone]);
    const t = setTimeout(() => {
      timers.current.delete(t);
      setLeaving((l) => l.filter((g) => !keys.has(g.key)));
    }, EXIT_MS);
    timers.current.add(t);
  }, [res, known]);
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);
  // 剛離開的車在同一次 render 就放進來（res.gone），不等 leaving 更新：
  // 否則元素會先被拿掉再重新掛上，車在那一格消失、再從離場的位置冒出來
  const seen = new Set(res.cur.map((c) => c.key));
  const out = [...res.cur];
  for (const c of [...(handed.current === res.gone ? [] : res.gone), ...leaving]) {
    if (seen.has(c.key)) continue;
    seen.add(c.key);
    out.push(c);
  }
  return out;
}

type CarsProps = {
  spots: BusSpot[];
  /** 各站中心的 y */
  ys: number[];
  /** 有沒有即時資料（沒有時車的消失不能說是開走） */
  known: boolean;
  /** 掛在車旁的標籤（路線頁的公車圖示，Figma busTypeIndicator），n 是同一位置的台數；不給就用右上角的數字 */
  tag?: (n: number) => ReactNode;
  /** 停靠藍點的直徑（路線頁照 Figma 是 20，首頁路線圖 16） */
  dot?: number;
};

/** 一條路線軸上所有的車 */
export function Cars({ spots, ys, known, tag, dot = GLOW }: CarsProps) {
  const cars = useCars(spots, ys.length - 1, known);
  const seen = new Set<number>();
  return cars.map((c) => {
    // 同一位置有好幾台時，只由其中一台標數量
    const p = progressOf(c);
    const n = c.exit || seen.has(p) ? 0 : cars.filter((o) => !o.exit && progressOf(o) === p).length;
    if (!c.exit) seen.add(p);
    return <RailCar key={c.key} car={c} ys={ys} trim={trimOf(c, cars, ys)} size={dot} badge={n > 1 && !tag ? n : 0} tag={n > 0 ? tag?.(n) : null} />;
  });
}

/** 停靠短條哪一側不畫：旁邊那段有行駛中的車，而且兩段會疊在一起 */
type Trim = { up: boolean; down: boolean };

/**
 * 首頁站距只有 52px，停靠短條的半截（17）和隔壁路段行駛中的藍條會疊住，交界處看得到接縫。
 * 這時只留行駛中的；站距夠大（路線頁）就不用收。
 */
function trimOf(c: Car, cars: Car[], ys: number[]): Trim {
  if (c.exit || !c.onStop) return { up: false, down: false };
  const busy = (from: number) => from >= 0 && from + 1 < ys.length && ys[from + 1] - ys[from] < BAR * 2 && cars.some((o) => !o.exit && !o.onStop && o.at === from);
  return { up: busy(c.at - 1), down: busy(c.at) };
}

type Pose<K extends string> = Record<K, number>;

/**
 * 一台車的動畫：React 只在資料改變時換目標，每一格由時鐘算出新的值交給 paint 直接寫 style。
 * 直線軸（RailCar）和環線（LoopMap.tsx）共用，差別只在 paint 怎麼把值畫出來。
 * speed：各個值的彈簧快慢；moved 表示這次換了路段（離站、進站、離場），同一段路上的新 GPS 是 false。
 * settle：換目標前調整目前的值（環線繞完一圈時把長度接回起點）。
 */
export function useMotion<K extends string>({ origin, to, leg, speed, paint, settle, glide }: {
  origin: Pose<K>;
  to: Pose<K>;
  leg: string;
  speed: (k: K, moved: boolean) => number;
  paint: (v: Pose<K>) => void;
  settle?: (v: Pose<K>) => Pose<K>;
  /**
   * 這個值這次改用等速滑行：用「上一筆到這一筆資料隔了多久」走完這段，剛好在下一筆資料來時到位。
   * 資料一筆接一筆來時車一直以真實的速度在動，不會先慢後快（彈簧追不上、換段時突然衝過去）。
   */
  glide?: (k: K) => boolean;
}) {
  const keys = Object.keys(to) as K[];
  const map = <T,>(f: (k: K) => T) => Object.fromEntries(keys.map((k) => [k, f(k)])) as Record<K, T>;
  // 目前畫面的值（位置＋速度）；只在第一次用 origin
  const cur = useRef<{ v: Record<K, Spring>; leg: string; at: number; every: number; frame: number }>({ v: map((k) => ({ x: origin[k], v: 0 })), leg: "", at: -1, every: GLIDE_FIRST, frame: 0 });
  const draw = () => paint(map((k) => cur.current.v[k].x));
  useLayoutEffect(() => {
    const moved = cur.current.leg !== leg;
    cur.current.leg = leg;
    if (settle) {
      const x = settle(map((k) => cur.current.v[k].x));
      cur.current.v = map((k) => ({ x: x[k], v: cur.current.v[k].v }));
    }
    const land = () => {
      cur.current.v = map((k) => ({ x: to[k], v: 0 }));
      draw();
      return false;
    };
    if (prefersReducedMotion()) return void land();
    // 資料的間隔：第一筆用即時資料的輪詢間隔；之後取實際間隔。隔太久（例如停站很久才離站）不算，沿用上一個估計
    // 第一次（剛出現）只記時間；之後第一筆新資料的間隔從出現時算起
    const t0 = performance.now();
    const since = (t0 - cur.current.at) / 1000;
    if (cur.current.at >= 0 && since <= GLIDE_MAX) cur.current.every = Math.max(GLIDE_MIN, since);
    cur.current.at = t0;
    // 滑行的速度：從目前畫面上的位置算起（不是從上一筆資料的位置），比資料間隔多留一點時間，
    // 正常情況下下一筆資料總是在車到位之前就來，車不會走走停停
    const vel = map((k) => (glide?.(k) ? Math.abs(to[k] - cur.current.v[k].x) / (cur.current.every * GLIDE_SLACK) : null));
    draw();
    // 換目標時接著上一個動畫的時鐘走：新資料進來的那一格車照常前進，不會停一格
    let last = t0 - cur.current.frame < 100 ? cur.current.frame : t0;
    return onFrame((now) => {
      const dt = frameTime(now - last);
      last = Math.max(last, now);
      cur.current.frame = last;
      const n = map((k): Spring => {
        const u = vel[k];
        return u === null ? step(cur.current.v[k], to[k], speed(k, moved), dt) : glideStep(cur.current.v[k], to[k], u, dt);
      });
      cur.current.v = n;
      if (keys.every((k) => atRest(n[k], to[k], k === "a" ? 0.005 : 0.1))) return land();
      draw();
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...keys.map((k) => to[k]), leg]);
  // 台數、標籤剛掛上來的那一格就要在對的位置
  useLayoutEffect(draw);
}

/** 在沒選中的頁面裡（RoutePages、App 用 hidden 藏起來）。只看屬性，不問版面，免得每台車都逼瀏覽器重排一次 */
const isHidden = (el: Element | null) => !el || !!el.closest("[hidden]");

/** 直線軸上的一台車：事件驅動的時間線（timeline.ts），離站、行駛、到站都是固定時長，不照資料間隔或 GPS 進度 */
/** 藍條長度（px）。Figma 的行駛是 34、停靠是 36；差 2px 看不出來，但途中改長度線會抖，所以一律 34 */
const BAR = 34;

const snapPx = (y: number) => {
  const d = devicePixelRatio || 1;
  return Math.round(y * d) / d;
};

function RailCar({ car, ys, badge, tag, size, trim }: { car: Car; ys: number[]; badge: number; tag: ReactNode; size: number; trim: Trim }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const ring = useRef<SVGGElement>(null);
  const tagEl = useRef<HTMLSpanElement>(null);
  const badgeEl = useRef<HTMLSpanElement>(null);
  // 標籤收回去時內容還在，不會先變空白
  const lastTag = useRef<ReactNode>(null);
  if (tag) lastTag.current = tag;
  const lastBadge = useRef(badge);
  if (badge > 1) lastBadge.current = badge;
  const yRef = useRef(ys);
  yRef.current = ys;
  const seen = useRef(0);
  // 藍條看得到的範圍：起站到終點；要收掉一側時改從那一站的站心開始（切口藏在站點底下）。
  // 上半截收起來的車開走時，那一側繼續遮著，不會先長出來再縮回去
  const cut = useRef({ at: car.at, up: trim.up });
  if (car.onStop || cut.current.at !== car.at) cut.current = { at: car.at, up: trim.up };
  const from = cut.current.up ? ys[car.at] - ys[0] : 0;
  const to = trim.down ? ys[ys.length - 1] - ys[car.at] : 0;

  const paint = useCallback((p: LegPose) => {
    if (line.current) {
      // 只移動，不改長度；位置對齊螢幕像素，兩端才不會一格清楚、一格模糊
      line.current.style.transform = `translate(-50%, ${snapPx(p.center - BAR / 2 - yRef.current[0])}px)`;
    }
    if (dot.current) {
      dot.current.style.transform = `translate(-50%, -50%) translateY(${p.dotAt}px) scale(${p.dot})`;
      dot.current.style.opacity = p.dot > 0 ? "1" : "0";
    }
    const dock = p.dot > 0 ? 1 : 0;
    if (ring.current) ring.current.style.opacity = String(dock);
    if (tagEl.current) {
      // Figma busStatusBar：停靠時標籤從藍點右緣伸出（軸心 +7），行駛時小圓點壓在膠囊上（軸心 −3.75），跟著藍條走
      const k = Math.min(1, p.dot);
      const y = snapPx((p.tail + p.head) / 2);
      tagEl.current.style.transform = `translate(${-3.75 + (TAG_DOCK + 3.75) * k}px, ${y}px) translateY(-50%)`;
    }
    if (badgeEl.current) badgeEl.current.style.transform = `translateY(${p.dotAt}px)`;
    // 到站完成：外圈擴散一次（延遲 = 長出延遲 + 長出時間的 40%，和示範頁一致）
    if (p.seq !== seen.current) {
      seen.current = p.seq;
      if (dot.current && p.seq > 0 && !isHidden(wrap.current)) spread(dot.current, TUNING.growDelay + TUNING.grow * 0.4, size * 1.64);
    }
  }, [size]);

  const pos = useCallback((i: number) => yRef.current[Math.min(i, yRef.current.length - 1)], []);
  const player = useLegPlayer(pos(car.at), paint, { len: BAR, bounds: [ys[0], ys[ys.length - 1]] }, () => isHidden(wrap.current));
  useLegEvents(player, car, pos);

  useLayoutEffect(() => {
    if (!car.exit || !wrap.current) return;
    // 離開時逐件淡出：整台一起淡出會自成一層，藍點會突然跑到站點下面
    const out = [...wrap.current.children].map((c) => c.animate([{ opacity: 0, offset: 1 }], { duration: prefersReducedMotion() ? 0 : FADE, easing: "ease-out", fill: "forwards" }));
    return () => out.forEach((x) => x.cancel());
  }, [car.exit]);

  return (
    <span ref={wrap} data-swap="car" className="absolute inset-0">
      {/* 藍線：畫在站點底下（z-0，站點是 z-[1]）。外層固定不動、負責遮住起訖站外面；裡面那一截長度固定，只有位置在動 */}
      <span
        className="absolute left-0 z-0 block w-full transition-[clip-path] ease-out motion-reduce:transition-none"
        style={{ top: ys[0], height: ys[ys.length - 1] - ys[0], clipPath: `inset(${from}px -8px ${to}px)`, transitionDuration: `${FADE}ms` }}
      >
        <span ref={line} className="bus-line absolute left-1/2 top-0 rounded-full will-change-transform" style={{ width: TUNING.lineWidth, height: BAR }} />
      </span>
      <span ref={dot} className="absolute left-1/2 top-0 z-[2] block will-change-transform" style={{ opacity: 0 }}>
        <StopGlow ring={ring} size={size} />
      </span>
      {lastTag.current && (
        <span ref={tagEl} className="absolute left-1/2 top-0 z-[3] block origin-left">
          {lastTag.current}
        </span>
      )}
      {/* 台數：同一顆元素淡入淡出；歸零時數字留著淡出，不會突然消失或突然冒出來 */}
      {lastBadge.current > 1 && (
        <span ref={badgeEl} className="absolute left-1/2 top-0 z-[3] block size-0">
          <span
            className={cn("absolute -top-4 left-1 z-[4] grid min-w-4 place-items-center rounded-full bg-text-primary px-1 text-[10px] font-bold leading-4 text-surface transition-opacity tnum starting:opacity-0", badge < 2 && "opacity-0")}
            style={{ transitionDuration: `${FADE}ms` }}
          >
            {lastBadge.current}
          </span>
        </span>
      )}
    </span>
  );
}
