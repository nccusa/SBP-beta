// 發車時刻（docs/polish-1-review.md B5）：時刻直接寫出來，不再靠左右滑的時間軸估時間。
//   2、3 路：放大「下一班」＋接下來三班（幾分後），下面依小時列出所有時刻；已過的淡化、下一班用藍 1，
//            現在之前的小時收起來。
//   1 路（機動發車）：沒有固定時刻，放大「目前約幾分一班」，下面列出接下來的尖峰／離峰時段。
// 藍色只用在「下一班／目前時段」，尖峰離峰用文字與粗細區分。
import type { MouseEvent, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { tr } from "@/i18n";
import { cn } from "@/lib/utils";
import { demandPeriods, fmt, headway, isPast, nextIndex, pad, periodIndex, toMins, type Period } from "@/logic";
import { Digits } from "./Digits";
import { toggleFold } from "./transitions";

/** 展開、收起由動畫接手；減少動態效果時交還瀏覽器 */
const fold = (e: MouseEvent<HTMLElement>) => {
  if (toggleFold(e.currentTarget)) e.preventDefault();
};

/** 收合列：文字和上下內容靠左對齊，箭頭跟在文字後面，朝下＝可展開、朝上＝可收起 */
function FoldSummary({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <summary
      onClick={fold}
      className={cn(
        "flex w-fit cursor-pointer list-none items-center gap-1 rounded-lg py-2 text-xs font-medium text-text-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
        className,
      )}
    >
      <span>{children}</span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform duration-(--move) ease-(--glide) group-open:rotate-180 motion-reduce:transition-none" />
    </summary>
  );
}

type Props = {
  /** 有班表的路線 */
  times?: string[];
  /** 1 路：服務時間與尖峰時段 */
  hours?: [string, string];
  peaks?: string[];
  freq?: [string, string][];
  now: number;
  /** 看的是今天的班表；不是的話不標下一班與已過 */
  live: boolean;
};

export function DepartureSchedule(p: Props) {
  return p.times ? <Times {...p} times={p.times} /> : <Periods {...p} />;
}

function Hero({ label, big, sub }: { label: string; big: string; sub?: string }) {
  return (
    <div className="grid gap-0.5 smooth-card bg-surface px-4 py-3 shadow-crater">
      <span className="text-xs text-text-secondary">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[30px] font-bold leading-tight text-text-primary tnum">{big}</span>
        {sub && <span className="text-sm font-medium text-text-secondary tnum"><Digits>{sub}</Digits></span>}
      </span>
    </div>
  );
}

const inMin = (d: number) => (d <= 0 ? tr("即將發車", "departing now") : tr(`${d} 分後`, `in ${d} min`));

// ── 2、3 路 ──

function Times({ times, now, live }: Props & { times: string[] }) {
  const mins = times.map(toMins);
  // 發車後 3 分鐘內仍算「這一班」（還來得及看到車），和路線列表的判斷一致
  const next = live ? nextIndex(times, now) : -1;
  const after = next >= 0 ? times.slice(next + 1, next + 4) : [];
  const done = live && next < 0;

  const hours = new Map<number, number[]>();
  times.forEach((t, i) => {
    const h = Math.floor(mins[i] / 60);
    hours.set(h, [...(hours.get(h) ?? []), i]);
  });
  const curH = Math.floor(now / 60);
  const rows = [...hours];
  // 今天的班表：現在這一小時之前的收起來（全部都過了就全部顯示）
  const split = live && !done ? rows.findIndex(([h]) => h >= curH) : 0;
  const early = split > 0 ? rows.slice(0, split) : [];
  const rest = split > 0 ? rows.slice(split) : rows;

  const state = (i: number) => (i === next ? "next" : live && isPast(mins[i], now) ? "past" : "later");
  const grid = (list: [number, number[]][]) => (
    <ul role="list" className="grid gap-2">
      {list.map(([h, idx]) => (
        <li key={h} className="grid grid-cols-[28px_1fr] items-center gap-2">
          <span className={cn("text-sm font-bold tnum", live && h === curH ? "text-text-primary" : "text-text-tertiary")}>
            {pad(h % 24)}
            <span className="sr-only">{tr("點", ":00")}</span>
          </span>
          <span className="flex flex-wrap gap-1.5">
            {idx.map((i) => (
              <Chip key={i} t={times[i]} state={state(i)} />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid gap-3">
      {next >= 0 ? (
        <Hero label={tr("下一班", "Next bus")} big={times[next]} sub={inMin(mins[next] - now)} />
      ) : (
        <Hero label={done ? tr("今日班次", "Today") : tr("首班", "First bus")} big={done ? tr("末班已過", "Service ended") : times[0]} />
      )}
      {after.length > 0 && (
        <ol role="list" aria-label={tr("接下來的班次", "Following departures")} className="grid">
          {after.map((t, k) => (
            <li key={t} className={cn("flex items-center justify-between px-1 py-2", k > 0 && "border-t border-edge")}>
              <span className="text-base font-bold text-text-primary tnum">{t}</span>
              <span className="text-sm text-text-secondary tnum"><Digits>{inMin(toMins(t) - now)}</Digits></span>
            </li>
          ))}
        </ol>
      )}
      <div className="grid gap-2">
        <span className="text-xs font-bold text-text-secondary">{tr(`全日 ${times.length} 班`, `${times.length} departures a day`)}</span>
        {early.length > 0 && (
          <details className="group">
            <FoldSummary>{tr(`更早的 ${early.length} 個小時`, early.length === 1 ? "Earlier hour" : `Earlier ${early.length} hours`)}</FoldSummary>
            {grid(early)}
          </details>
        )}
        {grid(rest)}
      </div>
    </div>
  );
}

function Chip({ t, state }: { t: string; state: "past" | "next" | "later" }) {
  return (
    <span
      className={cn(
        "min-w-11 rounded-full px-2 py-1 text-center text-sm tnum",
        state === "past" && "text-text-tertiary line-through decoration-text-tertiary/60",
        state === "later" && "bg-surface text-text-primary shadow-tag",
        state === "next" && "bg-primary font-bold text-on-primary shadow-tag-strong",
      )}
    >
      {state === "next" && <span className="sr-only">{tr("下一班 ", "Next bus ")}</span>}
      <span aria-hidden="true">{t.slice(3)}</span>
      <span className="sr-only">{t}</span>
      {state === "past" && <span className="sr-only">{tr("，已過", ", departed")}</span>}
    </span>
  );
}

// ── 1 路：機動發車 ──

function Periods({ hours, peaks, freq, now, live }: Props) {
  const info = { hours: hours!, peaks, freq };
  const segs = demandPeriods(info);
  const every = (peak: boolean) => tr(headway(info, peak).text.replace("鐘一班", ""), `~${headway(info, peak).mins} min`);
  const peakName = (peak: boolean) => (peak ? tr("尖峰", "Peak") : tr("離峰", "Off-peak"));
  const idx = live ? periodIndex(segs, now) : -1;
  const done = live && now > segs[segs.length - 1].b;
  // 今天：從目前時段（或下一個時段）開始列；其他日子列全部
  const from = live ? Math.max(0, idx >= 0 ? idx : segs.findIndex((g) => g.a > now)) : 0;
  const shown = done ? [] : segs.slice(from);
  const head = shown.slice(0, 5);
  const more = shown.slice(5);

  const row = (g: Period, first: boolean) => {
    const isNow = idx >= 0 && segs[idx] === g;
    return (
      <li key={g.a} className={cn("grid grid-cols-[104px_1fr_auto] items-center gap-2 px-1 py-2", !first && "border-t border-edge")}>
        <span className={cn("text-sm tnum", isNow ? "font-bold text-text-primary" : "text-text-secondary")}>
          {isNow && <span className="sr-only">{tr("目前 ", "Now ")}</span>}
          {fmt(g.a)}–{fmt(g.b)}
        </span>
        <span className={cn("text-sm", g.peak ? "font-bold text-text-primary" : "text-text-secondary")}>{peakName(g.peak)}</span>
        <span className="text-sm text-text-secondary">{every(g.peak)}</span>
      </li>
    );
  };

  return (
    <div className="grid gap-3">
      {idx >= 0 ? (
        <Hero label={tr("目前", "Now")} big={tr(`${every(segs[idx].peak)}一班`, `Every ${every(segs[idx].peak)}`)} sub={tr(`${peakName(segs[idx].peak)}，到 ${fmt(segs[idx].b)}`, `${peakName(segs[idx].peak)} until ${fmt(segs[idx].b)}`)} />
      ) : (
        <Hero label={done ? tr("今日班次", "Today") : tr("首班", "First bus")} big={done ? tr("末班已過", "Service ended") : fmt(segs[0].a)} />
      )}
      {head.length > 0 && (
        <ol role="list" aria-label={tr("發車時段", "Departure periods")} className="grid">
          {head.map((g, k) => row(g, k === 0))}
        </ol>
      )}
      {more.length > 0 && (
        <details className="group">
          <FoldSummary className="px-1">{tr(`之後的 ${more.length} 個時段`, more.length === 1 ? "1 more period" : `${more.length} more periods`)}</FoldSummary>
          <ol role="list" className="mt-1 grid">
            {more.map((g, k) => row(g, k === 0))}
          </ol>
        </details>
      )}
    </div>
  );
}
