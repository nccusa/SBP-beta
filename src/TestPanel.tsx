// 測試面板：網址加 ?test 才會出現。只用瀏覽器原生的表單元件，不為了它讓所有人多下載一套元件庫。
import type { ReactNode } from "react";
import { DAYS, fmt, toMins, type Day, type DayKey } from "./logic";
import type { Override } from "./useBuses";

export const control = "h-9 rounded-lg border border-neutral-02 bg-surface px-3 text-sm text-text-primary tnum";
const DAY_LABEL: Record<DayKey, string> = { weekday: "平日", weekend: "假日", winter: "寒假平日", "winter-weekend": "寒假假日", suspended: "春節停駛", "suspended-weekend": "春節停駛（假日）" };
const keyOf = (day: Day) => (Object.keys(DAYS) as DayKey[]).find((k) => DAYS[k] === day)!;
const button = `${control} cursor-pointer font-medium`;

type Props = { override: Override; now: number; day: Day; onChange: (o: Override) => void };

export function TestPanel({ override, now, day, onChange }: Props) {
  return (
    <section aria-label="測試模式" className="grid gap-3 rounded-lg border border-dashed border-neutral-02 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="grid">
          <b className="font-bold">測試模式</b>
          <span className="text-[13px] text-text-secondary">即時位置為模擬資料</span>
        </span>
        <button type="button" className={button} onClick={() => onChange({ ...override, on: false })}>
          回到現在時間
        </button>
      </div>
      <TimeControls now={now} day={day} onChange={onChange} />
    </section>
  );
}

/** 改測試時間與日別；動了任何一個就進入測試模式 */
export function TimeControls({ now, day, onChange, children }: Omit<Props, "override"> & { children?: ReactNode }) {
  const set = (mins = now, key = keyOf(day)) => onChange({ on: true, mins: Math.min(1439, Math.max(0, mins)), day: key });
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input type="time" aria-label="測試時間" className={control} value={fmt(now)} onChange={(e) => e.target.value && set(toMins(e.target.value))} />
        <select aria-label="測試日別" className={control} value={keyOf(day)} onChange={(e) => set(now, e.target.value as DayKey)}>
          {Object.entries(DAY_LABEL).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <span role="group" aria-label="調整分鐘" className="flex gap-1">
          {[-10, -1, 1, 10].map((s) => (
            <button key={s} type="button" className={button} aria-label={`${s > 0 ? "前進" : "倒退"} ${Math.abs(s)} 分鐘`} onClick={() => set(now + s)}>
              {s > 0 ? `+${s}` : `−${-s}`}
            </button>
          ))}
        </span>
        {children}
      </div>
      <input type="range" min={0} max={1439} value={now} aria-label="拖曳調整測試時間" className="w-full accent-primary" onChange={(e) => set(Number(e.target.value))} />
    </>
  );
}
