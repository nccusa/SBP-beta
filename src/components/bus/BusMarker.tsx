// 路線軸上的車。一台車＝一顆從頭到尾同一個元素的綠點，首頁路線圖、路線頁、介紹頁共用。
//   停靠：綠點在站上，有脈動
//   離站：同一顆點離開那一站往前走，身後的綠線連回剛離開的站
//   行駛：點依 GPS 往前滑，線跟著變長
//   進站：點滑進下一站，線收進車裡，脈動開始
//   出現與消失的位置見 track.ts（起站開進來、終點開出去、訊號中斷原地淡出）
// 畫面完全由 head（車）、tail（線尾）、a（在不在）三個值決定，每一格都能從當下接到新目標。
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";
import { useDark } from "@/theme";
import { TUNING } from "./tuning";
import { spread } from "./Ripple";
import { useLegEvents, useLegPlayer, type Pose as LegPose } from "./timeline";
import { EXIT_MS, FADE, GLIDE_FIRST, GLIDE_MAX, GLIDE_MIN, GLIDE_SLACK, atRest, frameTime, glideStep, onFrame, prefersReducedMotion, step, type Spring } from "./motion";
import type { BusSpot } from "./realtime";
import { progressOf, trackCars, type Car } from "./track";

const GLOW = 16; // 綠點直徑，蓋滿 14px 的站點

/**
 * 停靠綠點：照 Figma realtimeBusState（Location=station, Status=in）的 SVG 畫。
 * 綠點 Primary01 #81EDB9，帶新擬態的凸起陰影與內陰影；外面兩圈半透明的柔光（白→綠的放射漸層、30% 不透明、微模糊），
 * 取代原本的實線外框。座標照 Figma：綠點半徑 10，柔光半徑 13.2、16.4；整張圖依 size 等比縮放。
 * ring 只包柔光：停靠時亮、行駛時熄（不透明度由時間線控制）。
 */
const VIEW = 28; // 半邊的可視範圍（Figma 單位）：柔光加陰影最遠約 26，留一點不讓陰影被切掉
export function StopGlow({ className, ring, size = GLOW, children }: { className?: string; ring?: Ref<SVGGElement>; size?: number; children?: ReactNode }) {
  const id = useId().replace(/:/g, "");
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
        <defs>
          <filter id={`${id}h`} x="-40" y="-40" width="80" height="80" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feFlood floodOpacity="0" result="bg" />
            <feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="a" />
            <feMorphology radius="15.8345" operator="erode" in="SourceAlpha" result="e1" />
            <feOffset in="e1" dx="6.78621" dy="6.78621" />
            <feGaussianBlur stdDeviation="10.1793" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" />
            <feBlend in2="bg" result="s1" />
            <feOffset in="SourceAlpha" dx="-5.65517" dy="-5.65517" />
            <feGaussianBlur stdDeviation="8.48276" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0" />
            <feBlend in2="s1" result="s2" />
            <feMorphology radius="6.78621" operator="erode" in="SourceAlpha" result="e3" />
            <feOffset in="e3" dx="-7.91724" dy="-6.78621" />
            <feGaussianBlur stdDeviation="3.95862" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0" />
            <feBlend in2="s2" result="s3" />
            <feMorphology radius="2.26207" operator="erode" in="SourceAlpha" result="e4" />
            <feOffset in="e4" dx="3.3931" dy="4.52414" />
            <feGaussianBlur stdDeviation="4.52414" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.26 0" />
            <feBlend in2="s3" result="s4" />
            <feBlend in="SourceGraphic" in2="s4" result="shape" />
            <feGaussianBlur stdDeviation="1.6" />
          </filter>
          <filter id={`${id}c`} x="-30" y="-30" width="60" height="60" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feFlood floodOpacity="0" result="bg" />
            <feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="a" />
            <feMorphology radius="9.65517" operator="erode" in="SourceAlpha" result="e1" />
            <feOffset in="e1" dx="4.13793" dy="4.13793" />
            <feGaussianBlur stdDeviation="6.2069" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" />
            <feBlend in2="bg" result="s1" />
            <feOffset in="SourceAlpha" dx="-3.44828" dy="-3.44828" />
            <feGaussianBlur stdDeviation="5.17241" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0" />
            <feBlend in2="s1" result="s2" />
            <feMorphology radius="4.13793" operator="erode" in="SourceAlpha" result="e3" />
            <feOffset in="e3" dx="-4.82759" dy="-4.13793" />
            <feGaussianBlur stdDeviation="2.41379" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0" />
            <feBlend in2="s2" result="s3" />
            <feMorphology radius="1.37931" operator="erode" in="SourceAlpha" result="e4" />
            <feOffset in="e4" dx="2.06897" dy="2.75862" />
            <feGaussianBlur stdDeviation="2.75862" />
            <feComposite in2="a" operator="out" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.26 0" />
            <feBlend in2="s3" result="s4" />
            <feBlend in="SourceGraphic" in2="s4" result="shape" />
            <feOffset in="SourceAlpha" dx="1.6" dy="2.4" />
            <feGaussianBlur stdDeviation="2.52" />
            <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
            <feColorMatrix values="0 0 0 0 0.679688 0 0 0 0 1 0 0 0 0 0.845775 0 0 0 1 0" />
            <feBlend in2="shape" result="i1" />
            <feOffset in="SourceAlpha" dx="0.8" dy="0.8" />
            <feGaussianBlur stdDeviation="1.32" />
            <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
            <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.8 0" />
            <feBlend in2="i1" result="i2" />
            <feOffset in="SourceAlpha" dx="-0.8" dy="-0.8" />
            <feGaussianBlur stdDeviation="1.08" />
            <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.19 0" />
            <feBlend in2="i2" result="i3" />
            <feOffset in="SourceAlpha" dx="-1.6" dy="-1.6" />
            <feGaussianBlur stdDeviation="1.56" />
            <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
            <feColorMatrix values="0 0 0 0 0.459894 0 0 0 0 0.818491 0 0 0 0 0.647896 0 0 0 1 0" />
            <feBlend in2="i3" />
          </filter>
          <filter id={`${id}d`} x="-30" y="-30" width="60" height="60" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="a" />
            <feOffset in="SourceAlpha" dy="1.5" />
            <feGaussianBlur stdDeviation="2.5" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.6 0" />
            <feBlend in="SourceGraphic" result="shape" />
            <feOffset in="SourceAlpha" dx="-1.2" dy="-1.2" />
            <feGaussianBlur stdDeviation="2.7" />
            <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
            <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.4 0" />
            <feBlend in2="shape" result="i1" />
            <feOffset in="SourceAlpha" dx="2.4" dy="2.4" />
            <feGaussianBlur stdDeviation="2.5" />
            <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
            <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.4 0" />
            <feBlend in2="i1" />
          </filter>
          <radialGradient id={`${id}g1`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(-0.42 -0.42) scale(15.1385)">
            <stop style={{ stopColor: dark ? "var(--figma-primary-light)" : "#fff", stopOpacity: dark ? 0.5 : 1 }} />
            <stop offset="1" style={{ stopColor: "var(--figma-primary-light)" }} />
          </radialGradient>
          <radialGradient id={`${id}g2`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(-0.34 -0.34) scale(12.1846)">
            <stop offset="0.8" style={{ stopColor: dark ? "var(--figma-primary-light)" : "#fff", stopOpacity: dark ? 0.2 : 1 }} />
            <stop offset="1" style={{ stopColor: "var(--figma-primary-light)", stopOpacity: 0.53 }} />
          </radialGradient>
        </defs>
        {/* 柔光（外圈）：停靠時才亮。Figma 在柔光底下還墊了一顆不帶陰影的綠點（往下 0.4），讓柔光中心透出綠色 */}
        <g ref={ring} style={TUNING.keepRing ? undefined : { display: "none" }}>
          <circle cy="0.4" r="10" style={{ fill: "var(--figma-primary-light)" }} />
          {/* 深色：柔光改成綠色、不帶白色外光，像底稿裡綠色元件旁的淡淡綠暈 */}
          <circle r="16.4" fill={`url(#${id}g1)`} fillOpacity={dark ? 0.16 : 0.3} filter={dark ? undefined : `url(#${id}h)`} />
          <circle r="13.2" fill={`url(#${id}g2)`} fillOpacity={dark ? 0.18 : 0.3} />
        </g>
        <circle r="10" style={{ fill: "var(--figma-primary-light)" }} filter={`url(#${id}${dark ? "d" : "c"})`} />
      </svg>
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
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useLayoutEffect(() => {
    prev.current = { cars: res.cur, known };
    if (!res.gone.length) return;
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
  for (const c of [...res.gone, ...leaving]) {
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
  /** 照 Figma realtimeBusState 畫：停靠是穿過站點的綠短條、行駛是路段中間的綠膠囊（路線頁用）；不給就是描線 */
  bar?: boolean;
  /** 停靠綠點的直徑（路線頁照 Figma 是 20，首頁路線圖 16） */
  dot?: number;
};

/** 一條路線軸上所有的車 */
export function Cars({ spots, ys, known, tag, bar, dot = GLOW }: CarsProps) {
  const cars = useCars(spots, ys.length - 1, known);
  const seen = new Set<number>();
  return cars.map((c) => {
    // 同一位置有好幾台時，只由其中一台標數量
    const p = progressOf(c);
    const n = c.exit || seen.has(p) ? 0 : cars.filter((o) => !o.exit && progressOf(o) === p).length;
    if (!c.exit) seen.add(p);
    return <RailCar key={c.key} car={c} ys={ys} bar={bar} size={dot} badge={n > 1 && !tag ? n : 0} tag={n > 0 ? tag?.(n) : null} />;
  });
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

/** 直線軸上的一台車：事件驅動的時間線（timeline.ts），離站、行駛、到站都是固定時長，不照資料間隔或 GPS 進度 */
/** Figma realtimeBusState：停靠的綠短條 36、行駛的綠膠囊 34（px） */
const STUB = 36;
const CAPSULE = 34;

function RailCar({ car, ys, badge, tag, bar, size }: { car: Car; ys: number[]; badge: number; tag: ReactNode; bar?: boolean; size: number }) {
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

  const paint = useCallback((p: LegPose) => {
    if (line.current) {
      line.current.style.transform = `translate(-50%, ${Math.min(p.tail, p.head)}px)`;
      line.current.style.height = `${Math.max(0, p.head - p.tail)}px`;
      line.current.style.opacity = String(p.line);
    }
    if (dot.current) {
      dot.current.style.transform = `translate(-50%, -50%) translateY(${p.dotAt}px) scale(${p.dot})`;
      dot.current.style.opacity = p.dot > 0 ? "1" : "0";
    }
    const dock = bar ? (p.dot > 0 ? 1 : 0) : p.dot > 0 && p.line === 0 ? 1 : 0;
    if (ring.current) ring.current.style.opacity = String(dock);
    if (tagEl.current) {
      // Figma busStatusBar：停靠時標籤從綠點右緣伸出（軸心 +7），行駛時小圓點壓在膠囊上（軸心 −3.75），跟著綠條走
      const k = Math.min(1, p.dot);
      const y = bar ? (p.tail + p.head) / 2 : p.dotAt;
      tagEl.current.style.transform = `translate(${-3.75 + 10.75 * k}px, ${y}px) translateY(-50%)`;
    }
    if (badgeEl.current) badgeEl.current.style.transform = `translateY(${p.dotAt}px)`;
    // 到站完成：外圈擴散一次（延遲 = 長出延遲 + 長出時間的 40%，和示範頁一致）
    if (p.seq !== seen.current) {
      seen.current = p.seq;
      if (dot.current && p.seq > 0) spread(dot.current, TUNING.growDelay + TUNING.grow * 0.4, size * 1.64);
    }
  }, [bar, size]);

  const pos = useCallback((i: number) => yRef.current[Math.min(i, yRef.current.length - 1)], []);
  const player = useLegPlayer(pos(car.at), paint, bar ? { stub: STUB, capsule: CAPSULE, bounds: [ys[0], ys[ys.length - 1]] } : undefined);
  useLegEvents(player, car, pos);

  useLayoutEffect(() => {
    if (wrap.current) {
      wrap.current.style.transitionDuration = `${FADE}ms`;
      wrap.current.style.opacity = car.exit ? "0" : "1";
    }
  }, [car.exit]);

  return (
    <span ref={wrap} className="absolute inset-0 transition-opacity motion-reduce:transition-none">
      {/* 綠線：實色（和示範頁一樣），畫在站點底下（z-0，站點是 z-[1]），兩端藏在灰點下面 */}
      <span ref={line} className="bus-line absolute left-1/2 top-0 z-0 rounded-full" style={{ width: TUNING.lineWidth, height: 0, opacity: 0 }} />
      <span ref={dot} className="absolute left-1/2 top-0 z-[2] block" style={{ opacity: 0 }}>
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
