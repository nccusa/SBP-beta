// 環線版測試頁（loop.html）：只有三條路線的切換，用來評估環線式的顯示方式。
// 後台（班表、即時資料、車輛位置）和正式頁共用 useBuses。測試用的開關全部放在頁面最下面。
import { useEffect, useState } from "react";
import { control, TimeControls } from "@/TestPanel";
import { BusNavigationHeader } from "@/components/bus/BusNavigationHeader";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { LiveNotice } from "@/components/bus/LiveNotice";
import { LoopMap, type LoopView } from "@/components/bus/LoopMap";
import { ROUTE_NOS, routeOn, routeStatus, soonestRoute } from "@/components/bus/model";
import { routeTitle } from "@/components/bus/realtime";
import { NO_VEHICLES } from "@/components/bus/vehicles";
import { toMins } from "@/logic";
import { useBuses, type Override } from "@/useBuses";
import { RouteCarousel } from "@/components/bus/RouteCarousel";
import { simulate } from "./sim";

// 網址可以直接指定狀態，方便分享與截圖：loop.html?test=10:17&day=weekend&view=clip#route-2
const query = new URLSearchParams(location.search);
const TEST_AT = /^\d{1,2}:\d{2}$/.test(query.get("test") ?? "") ? query.get("test")! : undefined;
// 預設平日 10:17：1 路在跑、2 路三分鐘後發車、3 路正在返程，一次看得到三種情況
const INITIAL: Override = { on: !!TEST_AT, mins: toMins(TEST_AT ?? "10:17"), weekend: query.get("day") === "weekend" };
const SPEEDS = [
  [0, "暫停"],
  [1, "實際速度"],
  [6, "6 倍速"],
  [20, "20 倍速"],
] as const;

/** 測試時間每秒往前走 */
function useClock(on: boolean, speed: number, set: (f: (o: Override) => Override) => void) {
  useEffect(() => {
    if (!on || !speed) return;
    const id = setInterval(() => set((o) => ({ ...o, mins: Math.min(1439, o.mins + speed / 60) })), 1000);
    return () => clearInterval(id);
  }, [on, speed, set]);
}

export function LoopPage() {
  const [override, setOverride] = useState(INITIAL);
  const [speed, setSpeed] = useState<number>(6);
  const [view, setView] = useState<LoopView>(query.get("view") === "clip" ? "clip" : "side");
  useClock(override.on, speed, setOverride);
  const { now, isWeekend, computed, live, vehicles } = useBuses(override, simulate);
  const [no, setNo] = useState(() => ROUTE_NOS.find((n) => location.hash === `#route-${n}`) ?? soonestRoute(computed, now));
  const select = (v: string) => {
    setNo(v);
    history.replaceState(history.state, "", `#route-${v}`);
  };

  const slides = ROUTE_NOS.map((n) => {
    const today = computed.find(({ r }) => r.no === n);
    const v = vehicles[n] ?? NO_VEHICLES;
    let node;
    if (today) {
      const st = routeStatus(today.r, today.c, now);
      node = (
        <LoopMap
          r={today.r}
          v={v}
          known={live.status === "ok"}
          view={view}
          departure={{ big: st.big, small: st.small, sr: st.running ? "下一班 " : undefined }}
          queue={st.running ? today.c.queue : undefined}
        />
      );
    } else {
      const other = routeOn(n, !isWeekend)!.info;
      node = (
        <p className="px-5 py-4 text-sm leading-[1.6] text-text-secondary">
          <span className="block text-title3 text-text-primary">{isWeekend ? "假日" : "平日"}不行駛</span>
          {other.days} {other.hours.join("–")} 行駛。
        </p>
      );
    }
    return { value: n, label: routeTitle({ no: n }), busy: v.count > 0, node: <div className="numo-card">{node}</div> };
  });

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] select-none flex-col gap-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-[env(safe-area-inset-top)]">
      <BusNavigationHeader title="校車在哪裡？" />
      <main className="flex flex-col gap-4">
        <RouteCarousel slides={slides} value={no} onChange={select} between={<div className="px-2.5 empty:hidden has-[>:empty]:hidden"><LiveNotice status={live.status} /></div>} />
      </main>

      <section aria-label="測試用" className="mx-4 mt-auto grid gap-3 rounded-lg border border-dashed border-neutral-02 p-4">
        <DirectionSegmentedControl
          label="資料來源"
          value={override.on ? "sim" : "real"}
          onChange={(v) => setOverride((o) => ({ ...o, on: v === "sim" }))}
          options={[
            { value: "real", label: "真實資料" },
            { value: "sim", label: "模擬資料" },
          ]}
        />
        {override.on && (
          <TimeControls now={now} isWeekend={isWeekend} onChange={setOverride}>
            <select aria-label="模擬速度" className={control} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </TimeControls>
        )}
        <DirectionSegmentedControl
          label="版型"
          value={view}
          onChange={setView}
          options={[
            { value: "side", label: "側邊環線" },
            { value: "clip", label: "水平迴紋針" },
          ]}
        />
      </section>
    </div>
  );
}
