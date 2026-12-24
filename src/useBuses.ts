// 正式頁（App.tsx）與環線版測試頁（loop/LoopPage.tsx）共用的後台：現在時間 → 班表狀態 → 即時資料 → 車輛位置。
import { useEffect, useMemo, useState } from "react";
import type { Route, Season } from "./data";
import { DAYS, compute, liveWindow, routesOn, seasonsOn, taipeiClock, type DayKey } from "./logic";
import { mockLive, useLive, type Live, type LiveBus } from "./live";
import { buildVehicles, withParked } from "./components/bus/vehicles";
import { routeEtas, type Etas } from "./eta";

/** on：改用測試時間與模擬位置，不抓公開資料 */
export type Override = { on: boolean; mins: number; day: DayKey };

const BOTH: Season[] = ["term", "winter"];

function useNow(override: Override) {
  const [tick, setTick] = useState(() => Date.now());
  // 對齊整分更新（「幾分後」和手機時鐘同一刻換），回到前景時立刻對時
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(id);
      const t = Date.now();
      setTick(t);
      id = setTimeout(sync, 60_000 - (t % 60_000) + 20);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  if (override.on) return { now: Math.floor(override.mins), day: DAYS[override.day], seasons: DAYS[override.day].suspended ? BOTH.slice(0, 1) : BOTH };
  const { date, mins, day } = taipeiClock(tick);
  return { now: mins, day, seasons: seasonsOn(date) };
}

/** mock：測試時間的模擬位置怎麼產生；mins 可以有小數（不到一分鐘的部分） */
export function useBuses(override: Override, mock: (routes: Route[], mins: number) => LiveBus[] = mockLive) {
  const { now, day, seasons } = useNow(override);
  const routes = routesOn(day);
  const computed = useMemo(() => routes.map((r) => ({ r, c: compute(r, day, now) })), [routes, day, now]);
  // 只在抓取時段（liveWindow：首班前到末班後一段時間）抓即時動態（班表收班後，最後一趟還在路上）；測試模式改用模擬位置，因為真實資料對不上測試時間
  const onRoad = useMemo(() => (day.suspended ? [] : routes.filter((r) => liveWindow(r, now))), [routes, day, now]);
  const real = useLive(onRoad.length > 0 && !override.on);
  const live = useMemo<Live>(() => (override.on ? { status: "ok", buses: mock(onRoad, override.mins) } : real), [override.on, override.mins, onRoad, mock, real]);
  // 有班表的路線在發車前 3 分鐘內，預設車已停在行政大樓（去程第一站）；即時資料已有車停在那裡就不重複加
  const buses = useMemo(() => withParked(computed, live.buses), [computed, live]);
  // 車輛位置只在這裡算一次（vehicles.ts）：首頁路線圖、路線摘要、路線頁、方向切換器都讀這一份，不再各算各的
  const vehicles = useMemo(() => buildVehicles(routes, buses), [routes, buses]);
  // 預計到站（eta.ts）：每站的預計抵達時刻，只在路線頁顯示；倒數由路線頁自己每幾秒更新
  const etas = useMemo(() => Object.fromEntries(routes.map((r) => [r.no, routeEtas(r, buses, now * 60)])) as Record<string, Etas>, [routes, buses, now]);
  return { now, day, seasons, computed, live, vehicles, etas };
}
