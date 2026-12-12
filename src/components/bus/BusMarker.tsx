// 路線軸上的車。一台車＝一顆從頭到尾同一個元素的綠點，首頁路線圖、路線頁、介紹頁共用。
//   停靠：綠點在站上，有脈動
//   離站：同一顆點離開那一站往前走，身後的綠線連回剛離開的站
//   行駛：點依 GPS 往前滑，線跟著變長
//   進站：點滑進下一站，線收進車裡，脈動開始
//   出現與消失的位置見 track.ts（起站開進來、終點開出去、訊號中斷原地淡出）
// 畫面完全由 head（車）、tail（線尾）、a（在不在）三個值決定，每一格都能從當下接到新目標。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";
import { DEPART, EXIT_MS, GLIDE, GLIDE_FIRST, GLIDE_MAX, GLIDE_MIN, GLIDE_SLACK, MOVE, PRESENCE, PULSE, TRAIL, atRest, clamp01, frameTime, glideStep, loopTiming, onFrame, prefersReducedMotion, step, type Spring } from "./motion";
import type { BusSpot } from "./realtime";
import { carOrigin, carTarget, progressOf, trackCars, type Car } from "./track";

const GLOW = 16; // 綠點直徑，蓋滿 14px 的站點
const DOCK = 12; // 離站中心多近開始算「停好」（px）

/** 綠點：純 CSS，以圓心對稱；脈動是一圈細環，全站同一拍 */
export function StopGlow({ className, ring, size = GLOW, still, children }: { className?: string; ring?: Ref<HTMLSpanElement>; size?: number; still?: boolean; children?: ReactNode }) {
  const [timing] = useState(() => loopTiming(PULSE));
  return (
    <span className={cn("relative block", className)} style={{ width: size, height: size }}>
      <span ref={ring} className="absolute inset-0">
        {/* still：不脈動，停靠時只有一圈固定的外框 */}
        <span className={cn("absolute rounded-full", still ? "stop-ring-still -inset-[5px]" : "stop-ring inset-0")} style={still ? undefined : timing} />
      </span>
      <span className="stop-core absolute inset-0 grid place-items-center rounded-full">{children}</span>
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
  const now = new Set(res.cur.map((c) => c.key));
  return [...res.cur, ...leaving.filter((c) => !now.has(c.key))];
}

type CarsProps = {
  spots: BusSpot[];
  /** 各站中心的 y */
  ys: number[];
  /** 行駛中的車和站至少隔多遠 */
  gap: number;
  /** 有沒有即時資料（沒有時車的消失不能說是開走） */
  known: boolean;
  /** 停靠時掛在車旁的標籤（路線頁的公車圖示），n 是同一站的台數；不給就用右上角的數字 */
  tag?: (n: number) => ReactNode;
};

/** 一條路線軸上所有的車 */
export function Cars({ spots, ys, gap, known, tag }: CarsProps) {
  const cars = useCars(spots, ys.length - 1, known);
  const seen = new Set<number>();
  return cars.map((c) => {
    // 同一位置有好幾台時，只由其中一台標數量
    const p = progressOf(c);
    const n = c.exit || seen.has(p) ? 0 : cars.filter((o) => !o.exit && progressOf(o) === p).length;
    if (!c.exit) seen.add(p);
    return <RailCar key={c.key} car={c} ys={ys} gap={gap} badge={n > 1 && !(tag && c.onStop) ? n : 0} tag={n > 0 && c.onStop ? tag?.(n) : null} />;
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
  const cur = useRef<{ v: Record<K, Spring>; leg: string; at: number; every: number; frame: number }>({ v: map((k) => ({ x: origin[k], v: 0 })), leg: "", at: 0, every: GLIDE_FIRST, frame: 0 });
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
    const t0 = performance.now();
    const since = (t0 - cur.current.at) / 1000;
    if (cur.current.at && since <= GLIDE_MAX) cur.current.every = Math.max(GLIDE_MIN, since);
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

/** 直線軸上的一台車 */
function RailCar({ car, ys, gap, badge, tag }: { car: Car; ys: number[]; gap: number; badge: number; tag: ReactNode }) {
  const line = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const tagEl = useRef<HTMLSpanElement>(null);
  const badgeEl = useRef<HTMLSpanElement>(null);
  // 標籤收回去時內容還在，不會先變空白
  const lastTag = useRef<ReactNode>(null);
  if (tag) lastTag.current = tag;

  const paint = ({ head, tail: t, a: presence }: Pose<"head" | "tail" | "a">) => {
    const a = clamp01(presence);
    const tail = Math.min(t, head);
    const dock = clamp01(1 - Math.min(...ys.map((y) => Math.abs(head - y))) / DOCK);
    if (line.current) {
      line.current.style.transform = `translate(-50%, ${tail}px)`;
      line.current.style.height = `${head - tail}px`;
      line.current.style.opacity = head - tail < 0.5 ? "0" : String(a);
    }
    if (dot.current) dot.current.style.transform = `translate(-50%, -50%) translateY(${head}px) scale(${(0.85 + 0.15 * dock) * a})`;
    if (ring.current) ring.current.style.opacity = String(dock);
    // 標籤從車身伸出來、收回車身；台數只淡入淡出（縮小時字會看不清楚）
    if (tagEl.current) {
      tagEl.current.style.transform = `translate(7px, ${head}px) translateY(-50%) scale(${dock * a})`;
      tagEl.current.style.opacity = String(dock * a);
    }
    if (badgeEl.current) {
      badgeEl.current.style.transform = `translateY(${head}px)`;
      badgeEl.current.style.opacity = String(a);
    }
  };

  useMotion({
    origin: carOrigin(car, ys, gap),
    to: carTarget(car, ys, gap),
    leg: `${car.at}${car.onStop}${car.exit ?? ""}`,
    // 同一段路上的新 GPS 慢慢滑；離站、進站、離場馬上動
    speed: (k, moved) => (k === "head" ? (moved || car.onStop ? MOVE : GLIDE) : k === "tail" ? TRAIL : car.exit === "end" ? DEPART : PRESENCE),
    paint,
  });

  return (
    <>
      <span ref={line} className="car-trail absolute left-1/2 top-0 z-[1] w-1 rounded-full" style={{ height: 0 }} />
      <span ref={dot} className="absolute left-1/2 top-0 z-[2] block">
        <StopGlow ring={ring} />
      </span>
      {lastTag.current && (
        <span ref={tagEl} className="absolute left-1/2 top-0 z-[3] block origin-left">
          {lastTag.current}
        </span>
      )}
      {badge > 0 && (
        <span ref={badgeEl} className="absolute left-1/2 top-0 z-[3] block size-0">
          <span className="absolute -top-4 left-1 z-[4] grid min-w-4 place-items-center rounded-full bg-text-primary px-1 text-[10px] font-bold leading-4 text-white tnum">{badge}</span>
        </span>
      )}
    </>
  );
}
