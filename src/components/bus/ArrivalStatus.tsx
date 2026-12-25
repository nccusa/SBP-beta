// Figma arrivalStatus（1:953）：站名右側的 115×45 膠囊（比 360 窄的手機縮成 102，把寬度留給站名）
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Digits } from "./Digits";
import { FADE, SWAP_OUT } from "./motion";
import { isTranslating } from "./transitions";
import { TUNING } from "./tuning";

export type ArrivalTone = "idle" | "pale" | "arriving" | "active" | "off";
/** delay：視覺上晚多久換（ms），讓狀態從車的位置往前傳；旁白不延遲 */
export type Arrival = { tone: ArrivalTone; big: string; small?: string; sr?: string; delay?: number };

// 對照 Figma arrivalStatus（1:953）的四種狀態與標註：
//   Current/Arriving（藍 1 實心、#F0F0F0 粗體 16）：車停在這站，或行駛中的車最近的下一站
//   Next（藍 3）：上面那一站的下一站；Default（灰）：其他站、未發車；No Service（灰框、無陰影）：末班已過、今日停駛
const TONE: Record<ArrivalTone, string> = {
  idle: "border-stroke bg-surface text-text-primary shadow-pill",
  pale: "border-next-edge bg-next text-text-primary shadow-pill-pale",
  // 進站中（一分鐘內）和停靠中同一種：Figma 的 Current/Arriving
  arriving: "border-primary-edge bg-primary text-on-primary shadow-pill-active",
  active: "border-primary-edge bg-primary text-on-primary shadow-pill-active",
  off: "border-neutral-02 bg-surface text-text-tertiary",
};
const TEXT: Record<ArrivalTone, string> = { idle: "text-base font-medium", pale: "text-base font-medium", arriving: "text-base font-bold", active: "text-base font-bold", off: "text-base font-medium" };

/** 內容晚 delay 毫秒才換；等待期間繼續顯示原本的，不會出現空白 */
function useDelayed(value: Arrival | null): Arrival | null {
  const [shown, setShown] = useState(value);
  // 不延遲的狀態在同一格就換（不等下一個 setTimeout），和車、站點同步
  const now = !value?.delay;
  const key = value && `${value.tone}|${value.big}|${value.small}`;
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (now) return setShown(latest.current);
    const t = setTimeout(() => setShown(latest.current), latest.current?.delay ?? 0);
    return () => clearTimeout(t);
  }, [key, now]);
  return now ? value : shown;
}

/** 正在退場的字：from 是換掉那一刻的濃淡（才淡入到一半就被換掉，要從那裡退，不能先變全濃） */
type Old = { v: Arrival; n: number; at: number; from: number };
/**
 * 換字：舊字淡出的同時新字淡入，疊在同一格，任何一格都看得到字（不會整顆膠囊閃一下空白）。
 * 每個字從頭到尾是同一個元素：連續換好幾次時，前面的還在退場就讓它退完。
 */
function SwapText({ value }: { value: Arrival }) {
  const [now, setNow] = useState<{ v: Arrival; n: number; at: number; old: Old[] }>({ v: value, n: 0, at: -Infinity, old: [] });
  if (now.v !== value) {
    // 只有倒數的數字變了（「3 分後」→「2 分後」）就直接換，不做轉場
    const same = now.v.tone === value.tone && now.v.small === value.small;
    const text = (v: Arrival) => `${v.tone}${v.big}${v.small}`;
    const at = performance.now();
    if (same || text(now.v) === text(value) || isTranslating()) setNow({ ...now, v: value });
    else setNow({ v: value, n: now.n + 1, at, old: [...now.old.filter((o) => at - o.at < FADE), { v: now.v, n: now.n, at, from: Math.min(1, (at - now.at) / FADE) }] });
  }
  const text = (v: Arrival, n: number, cls: string, style: CSSProperties) => (
    <span key={n} className={cn("col-start-1 row-start-1", cls, v.small ? "text-[20px] font-medium tnum" : TEXT[v.tone])} style={style}>
      <Digits>{v.big}</Digits>
      {v.small && <span className="ms-1 text-xs font-medium">{v.small}</span>}
    </span>
  );
  return (
    <>
      {now.old.map((o) => text(o.v, o.n, "swap-out", { ...SWAP_OUT, "--from": o.from } as CSSProperties))}
      {text(now.v, now.n, now.n > 0 ? "swap-in" : "", { animationDuration: `${FADE}ms` })}
    </>
  );
}

/**
 * 每站固定一個膠囊位置。狀態改變時是同一顆膠囊換底色、換字，不是拿掉再放一顆新的；
 * 沒有狀態時往靠路線軸的左側收起來，有狀態時從同一側長出來。
 */
export function ArrivalSlot({ value }: { value: Arrival | null }) {
  // 淡藍（將進站）晚一點才亮，淡入時間也用 tuning 的值
  const shown = useDelayed(value?.tone === "pale" ? { ...value, delay: TUNING.paleDelay } : value);
  // 收起來的過程中保留最後的內容
  const last = useRef(shown);
  if (shown) last.current = shown;
  const v = last.current;
  return (
    <span className="grid h-[45px] w-[115px] max-[359px]:w-[102px] shrink-0 place-items-center">
      {/* 旁白讀現在的狀態，不等動畫 */}
      {value && (
        <span className="sr-only">
          {value.sr}
          {value.big}
          {value.small}
        </span>
      )}
      {v && (
        <span
          aria-hidden="true"
          className={cn(
            "grid h-[45px] w-[115px] max-[359px]:w-[102px] origin-left place-items-center whitespace-nowrap rounded-[40px] border leading-[1.5]",
            "transition-[opacity,transform,background-color] ease-out starting:scale-90 starting:opacity-0 motion-reduce:transition-none",
            TONE[v.tone],
            !shown && "scale-90 opacity-0",
          )}
          style={{ transitionDuration: `${v.tone === "pale" ? TUNING.paleFade : FADE}ms` }}
        >
          <SwapText value={v} />
        </span>
      )}
    </span>
  );
}
