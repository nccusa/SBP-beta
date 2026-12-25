// 切換器（去程／返程、平日／假日、路線）。Figma directionSegmentedControl（1:1702）：內凹軌道上浮起一顆選中的按鈕，沒有框線；
// 文字照 Open NCCU Web 的 Segmented control，同為 14px Bold：選中用 accent-text，沒選中用次要文字色（Figma 的 #AEAEB2 對比不足）
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { tr } from "@/i18n";
import { cn } from "@/lib/utils";
import { FADE } from "@/components/bus/motion";
import { MOTION } from "@/components/bus/moves";
import { GLIDE, TIME } from "@/components/bus/time";
import { FOCUS } from "./focus";

type Option<T extends string> = { value: T; label: string };

/** 選取塊停在第 i 格的位移 */
const thumbAt = (i: number) => `translateX(calc((100% - 8px) * ${i}))`;

/** 這個方向有車的小藍點。選中的那一格不顯示（hide），出現、消失和選取塊同一個節奏 */
function BusDot({ hide, bus, timing }: { hide: boolean; bus: boolean; timing: CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 transition-opacity motion-reduce:transition-none"
      style={{ opacity: hide ? 0 : 1, ...timing }}
    >
      <span
        className="stop-core block size-1.5 rounded-full transition-[opacity,transform] motion-reduce:transition-none"
        // 車從這個方向的終點開出去之後，另一個方向的點才亮
        style={{ opacity: bus ? 1 : 0, transform: `scale(${bus ? 1 : 0})`, transitionDuration: `${FADE}ms`, transitionDelay: `${bus ? FADE : 0}ms` }}
      />
    </span>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  marker,
  markerOn,
  busy,
  busyText = tr("這個方向有車", "buses running this way"),
  instant,
  pending,
  led,
}: {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** 放在某一項文字前面的小標記（例如定位圖示） */
  marker?: ReactNode;
  /** 標記放在哪一項；不給就跟著選中的 */
  markerOn?: T;
  /** 各方向有沒有車：沒選中的方向有車時，在標籤旁亮藍 1 小點 */
  busy?: Partial<Record<T, boolean>>;
  /** 不是使用者換的：選取塊直接到位 */
  instant?: boolean;
  /** 還沒決定選哪一個：選取塊先不出現，決定後直接在那一格亮起，不從別格滑過來 */
  pending?: boolean;
  /** 選取塊由 switchDir 帶著走，和下面的內容同一個節奏；這裡只負責換色 */
  led?: boolean;
  /** 小藍點的旁白說法 */
  busyText?: string;
}) {
  // 標籤換色、小藍點：選取塊經過時才換，不在按下的那一刻先換好
  const { dur, tint } = MOTION.dir;
  const timing: CSSProperties = led ? { transitionDuration: `${dur * tint.dur}ms`, transitionDelay: `${dur * tint.delay}ms` } : {};
  // 單選群組的鍵盤操作：Tab 只停在選中的那一個，方向鍵換選項（選取跟著焦點走）
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (options.findIndex((o) => o.value === value) + step + options.length) % options.length;
    onChange(options[i].value);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[i]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className="relative flex h-9 items-center rounded-full bg-surface px-2 py-1 shadow-segment-track">
      {/* 選取塊只有一個，換選項時滑過去（寬度 = 一格＋左右各 4px） */}
      {!pending && (
        <span
          aria-hidden="true"
          data-thumb={led || undefined}
          className="absolute inset-y-1 left-1 rounded-full bg-surface shadow-segment transition-transform motion-reduce:transition-none"
          style={{
            width: `calc((100% - 16px) / ${options.length} + 8px)`,
            transform: thumbAt(options.findIndex((o) => o.value === value)),
            transitionDuration: `${instant || led ? 0 : TIME.move}ms`,
            transitionTimingFunction: GLIDE,
          }}
        />
      )}
      {options.map((o) => {
        const on = o.value === value;
        const dot = !on && !!busy?.[o.value];
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => !on && onChange(o.value)}
            className={cn(
              FOCUS,
              "relative flex h-full min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full px-2.5 text-sm font-bold tracking-[0.04em] transition-colors motion-reduce:transition-none",
              on && !pending ? "text-accent-text" : "text-text-secondary",
            )}
            style={timing}
          >
            <span data-lang className="relative flex min-w-0 items-center gap-1">
              {(markerOn ? o.value === markerOn : on) && marker}
              <span className="truncate leading-[1.5]">{o.label}</span>
              {/* 小藍點的位置一直都在（沒車時透明），所以亮起來時標籤不會位移；選中的項目兩側也一樣寬 */}
              <BusDot
                hide={on}
                bus={!!busy?.[o.value]}
                timing={timing}
              />
              {dot && <span className="sr-only">{tr(`（${busyText}）`, ` (${busyText})`)}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
