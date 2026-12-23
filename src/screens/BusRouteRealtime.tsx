// 路線頁（Figma busRouteOneRealtime／Two／Three）：一條路線的全部。
//   上：這條路線現在的車（停靠站清單＋即時位置），第一站旁是下一班、站名下是排隊位置
//   下：這條路線的班表卡（與「班表與規定」頁同一張，只是不重複列停靠站）
// 今天不行駛的路線（假日 1 路）也有這一頁：說明今天不行駛，下面照樣給它行駛日的班表。
import { Info } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Etas } from "@/eta";
import { LiveNotice } from "@/components/bus/LiveNotice";
import type { Live as LiveState } from "@/live";
import { BusNavigationHeader, GlassIconButton } from "@/components/bus/BusNavigationHeader";
import { BusRouteInfo } from "@/components/bus/BusRouteInfo";
import { RouteBadge } from "@/components/bus/RouteBadge";
import { RoutePages } from "@/components/bus/RoutePages";
import { StationListWithProgress, listHeight } from "@/components/bus/StationListWithProgress";
import { MOTION, switchDir } from "@/components/bus/transitions";
import { routeOn, routeStatus } from "@/components/bus/model";
import { dirLabel, routeTitle, stopsOf } from "@/components/bus/realtime";
import { busyDirs, type RouteVehicles } from "@/components/bus/vehicles";
import type { Dir, Route } from "@/data";
import { dataText, queueText, stopName, tr } from "@/i18n";
import type { Computed } from "@/logic";

type Props = {
  no: string;
  /** 今天有行駛時的資料；今天不行駛就是 undefined */
  today?: { r: Route; c: Computed };
  now: number;
  isWeekend: boolean;
  /** 這條路線的車輛位置（vehicles.ts），和首頁讀同一份 */
  vehicles: RouteVehicles;
  /** 這條路線每站的預計抵達時刻（eta.ts） */
  etas?: Etas;
  /** 測試模式的時間（分鐘，可有小數）；倒數改用它 */
  testMins?: number;
  liveStatus: LiveState["status"];
  /** 手機的返回鈕；寬螢幕由左側側邊欄換頁，不給 */
  onBack?: () => void;
  testSlot?: ReactNode;
  /** 寬螢幕（≥ 1024）：頁首改成左對齊的路線名，停靠站與班表左右並排 */
  wide?: boolean;
};

export function BusRouteRealtime({ no, today, now, isWeekend, vehicles, etas, testMins, liveStatus, onBack, testSlot, wide }: Props) {
  const title = routeTitle({ no });
  // 班表卡：今天有行駛就給今天的，否則給另一種日子的
  const sched = routeOn(no, isWeekend) ?? routeOn(no, !isWeekend);
  const hours = sched?.info.hours.join("–");
  const scrollToInfo = () => document.getElementById("route-info")?.scrollIntoView({ behavior: "smooth" });

  const notice = (
    <p role="status" className="numo-card mx-1.5 px-5 py-4 text-sm leading-[1.6] text-text-secondary">
      <span className="block text-title3 text-text-primary">{isWeekend ? tr("假日不行駛", "No service on weekends and holidays") : tr("平日不行駛", "No service on weekdays")}</span>
      {sched && tr(`${sched.info.days} ${hours} 行駛，班表如下。`, `Runs ${dataText(sched.info.days)}, ${hours}. Timetable below.`)}
    </p>
  );

  if (wide) {
    return (
      <>
        <header className="flex items-center gap-3 px-4 pt-6">
          <RouteBadge no={no} live={vehicles.spots.up.length + vehicles.spots.down.length > 0} off={!today} />
          <h1 className="text-[22px] font-bold leading-tight text-text-primary">{title}</h1>
        </header>
        {testSlot}
        <main className="grid grid-cols-[minmax(0,1fr)_minmax(320px,1fr)] items-start gap-6 px-4 pb-10 pt-4">
          <div className="flex flex-col gap-4">
            {today ? (
              <>
                <LiveNotice status={liveStatus} />
                <Live today={today} now={now} v={vehicles} etas={etas} testMins={testMins} status={liveStatus} />
              </>
            ) : (
              notice
            )}
          </div>
          {sched && (
            <div className="flex flex-col gap-3" id="route-info">
              <BusRouteInfo r={sched.info} now={now} live={!!today} heading={tr("班表", "Timetable")} />
            </div>
          )}
        </main>
      </>
    );
  }

  return (
    <>
      <BusNavigationHeader
        title={title}
        onBack={onBack}
        meta={sched && `${dataText(sched.info.days)} ${hours}${tr("・", " · ")}${sched.info.ends.map(stopName).join(" ⇄ ")}`}
        action={
          sched && (
            <GlassIconButton label={tr(`${title}班表`, `${title} timetable`)} onClick={scrollToInfo}>
              <Info className="size-5" strokeWidth={2} aria-hidden="true" />
            </GlassIconButton>
          )
        }
      />
      {testSlot}
      <main className="flex flex-col gap-5 px-2.5 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-3">
        {today ? (
          <>
            <LiveNotice status={liveStatus} />
            <Live today={today} now={now} v={vehicles} etas={etas} testMins={testMins} status={liveStatus} />
          </>
        ) : (
          notice
        )}

        {sched && (
          <div className="flex scroll-mt-4 flex-col gap-3 px-1.5" id="route-info">
            <BusRouteInfo r={sched.info} now={now} live={!!today} heading={tr("班表", "Timetable")} />
          </div>
        )}
      </main>
    </>
  );
}

/** 臺北時間當天第幾秒，每 5 秒更新（倒數用；「幾分後」以分鐘顯示，5 秒的誤差看不出來） */
const taipeiSec = () => Math.floor((Date.now() / 1000 + 8 * 3600) % 86400);
function useTaipeiSec(testMins?: number) {
  const [sec, setSec] = useState(taipeiSec);
  useEffect(() => {
    if (testMins !== undefined) return;
    const sync = () => setSec(taipeiSec());
    const id = setInterval(sync, 5_000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [testMins]);
  return testMins !== undefined ? Math.floor(testMins * 60) : sec;
}

function Live({ today: { r, c }, now, v, etas, testMins, status }: { today: { r: Route; c: Computed }; now: number; v: RouteVehicles; etas?: Etas; testMins?: number; status: LiveState["status"] }) {
  const sec = useTaipeiSec(testMins);
  // 預設方向要等第一筆即時資料到了才決定（直接打開路線頁時，一開始還沒有資料），那一次直接到位不滑動。
  // 決定之後就固定，不會因為車開走而在使用者眼前換方向；使用者自己選過就照他的
  const [picked, setPicked] = useState<{ dir: Dir; auto: boolean } | null>(null);
  if (picked === null && status === "ok") setPicked({ dir: v.dir, auto: true });
  const dir = picked?.dir ?? v.dir;
  const st = routeStatus(r, c, now);

  const page = (d: Dir) => {
    const stops = stopsOf(r, d);
    const up = d === "up";
    return {
      height: listHeight(stops.length),
      node: (
        <StationListWithProgress
          label={tr(`${dirLabel(r, d)}的停靠站與即時位置`, `${dirLabel(r, d)}: stops and live positions`)}
          stops={stops}
          spots={v.spots[d]}
          etas={etas?.[d]}
          sec={sec}
          known={status === "ok"}
          departure={up ? { big: st.big, small: st.small, sr: st.running ? tr("下一班 ", "Next bus: ") : undefined, off: !st.running } : undefined}
          firstSub={up && st.running && <span className="truncate text-xs text-text-secondary">{queueText(c.queue)}</span>}
          turnIndex={up ? stops.length - 1 : 0}
        />
      ),
    };
  };

  // 去程、返程兩頁，按切換器直接換頁（沒有滑動）
  const busy = busyDirs([v]);
  const slide = (d: Dir) => ({ value: d, label: dirLabel(r, d), busy: busy[d], node: <div className="numo-card">{page(d).node}</div> });

  return (
    <>
      <h2 className="sr-only">{tr("停靠站與即時位置", "Stops and live positions")}</h2>
      <RoutePages
        slides={[slide("up"), slide("down")]}
        value={dir}
        onChange={(d) => switchDir(() => setPicked({ dir: d as Dir, auto: false }), d === "down")}
        busyText={tr("這個方向有車", "buses running this way")}
        instant={!picked || picked.auto}
        dur={MOTION.dir.dur}
        flush
      />
    </>
  );
}
