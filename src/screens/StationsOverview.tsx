// 首頁：「現在」——各站的車在哪、該搭哪個方向、各路線幾分後發車。
// 上半是站點路線圖；下半是三條路線的一行摘要（點進路線頁）與「班表與規定」入口。
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { LocateFixed } from "lucide-react";
import { BusNavigationHeader } from "@/components/bus/BusNavigationHeader";
import { NO_VEHICLES, busyDirs, type Vehicles } from "@/components/bus/vehicles";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { StationRouteMatrix } from "@/components/bus/StationRouteMatrix";
import { BusInfoTag, BusInfoTags } from "@/components/bus/BusInfoTags";
import { BusRouteList, SectionTitle, type BusRouteListItem } from "@/components/bus/BusRouteList";
import { LangButton } from "@/components/bus/LangButton";
import { LiveNotice } from "@/components/bus/LiveNotice";
import { Footer } from "@/components/bus/Footer";
import { RouteBadge } from "@/components/bus/RouteBadge";
import { MOTION, intro, settleDir, switchDir } from "@/components/bus/transitions";
import { ROUTE_NOS, routeHref, routeStatus } from "@/components/bus/model";
import { mergedStops, routeTitle } from "@/components/bus/realtime";
import type { Dir, Route } from "@/data";
import { comma, queueText, stopName, tr } from "@/i18n";
import type { Live } from "@/live";
import type { Computed } from "@/logic";
import { MARK_METERS, STOP_COORDS, dirForStop, getGeoPref, getLastDir, setLastDir, locateOnce, nearestStop } from "@/geo";

const params = new URLSearchParams(location.search);
// ?dir=up／down 指定方向，優先於定位（截圖、討論用）
const DIR_PARAM: Dir | null = params.get("dir") === "down" ? "down" : params.get("dir") === "up" ? "up" : null;
// 測試模式下 ?at=站名 模擬「人在這一站」
const AT_PARAM = params.has("test") ? params.get("at") : null;
// 測試模式下 ?pos=緯度,經度 模擬一個實際位置（例如離校園很遠），走和真的定位一樣的判斷
const POS_PARAM = params.has("test") ? /^(-?[\d.]+),(-?[\d.]+)$/.exec(params.get("pos") ?? "") : null;

type Props = {
  computed: { r: Route; c: Computed }[];
  isWeekend: boolean;
  now: number;
  /** 已整理好的車輛位置（vehicles.ts）：路線圖、路線摘要、右欄路線頁、方向切換器都讀這一份 */
  vehicles: Vehicles;
  liveStatus: Live["status"];
  testSlot?: ReactNode;
  /** 剛在介紹頁同意定位 */
  justAllowed?: boolean;
};

/** 等定位決定方向的時間上限 */
const WAIT_MS = 900;

export function StationsOverview({ computed, isWeekend, now, vehicles, liveStatus, testSlot, justAllowed }: Props) {
  // 有開定位：先等位置決定方向再畫（最多 WAIT_MS），第一眼就是對的方向，不會先畫去程再換成返程。
  // 等不到就用上次看的方向；之後位置才到，也不在使用者眼前換，只在切換器上標出建議的方向
  const locating = !DIR_PARAM && (AT_PARAM || POS_PARAM ? false : getGeoPref() === "on");
  const [first] = useState(() => {
    const pos = AT_PARAM ? (STOP_COORDS[AT_PARAM] ?? null) : POS_PARAM ? ([Number(POS_PARAM[1]), Number(POS_PARAM[2])] as [number, number]) : null;
    const stop = pos && nearestStop(pos);
    return { here: pos && nearestStop(pos, MARK_METERS), stop: DIR_PARAM ? null : stop, dir: DIR_PARAM ?? (pos ? dirForStop(stop) : locating ? getLastDir() : "up") };
  });
  const [dir, setDir] = useState<Dir>(first.dir);
  const [pending, setPending] = useState(locating);
  // 依位置判斷的站：它的方向在切換器上標小定位圖示
  const [autoStop, setAutoStop] = useState<string | null>(first.stop);
  // 離你最近的站（300 公尺內），在路線圖上標出來；位置只在這支手機上算，不上傳也不儲存
  const [here, setHere] = useState<string | null>(first.here);
  useEffect(() => {
    if (AT_PARAM || POS_PARAM || getGeoPref() !== "on") return;
    let alive = true;
    let decided = !!DIR_PARAM;
    const decide = (pos: [number, number] | null) => {
      if (!alive || decided) return;
      decided = true;
      settleDir(() => {
        if (pos) setDir(dirForStop(nearestStop(pos)));
        setPending(false);
      });
    };
    // 剛在介紹頁按下「允許定位」：瀏覽器正在詢問，等答案的時間由使用者決定，多等一下
    const t = setTimeout(() => decide(null), justAllowed ? 6000 : WAIT_MS);
    const mark = (pos: [number, number] | null) => {
      if (!alive) return;
      setHere(pos && nearestStop(pos, MARK_METERS));
      if (pos && !DIR_PARAM) setAutoStop(nearestStop(pos));
    };
    // 粗略位置先到就先用；它失敗時還有精確的那一次可以等
    void locateOnce(true).then((pos) => {
      if (!pos || !alive) return;
      if (!DIR_PARAM) setAutoStop((s) => s ?? nearestStop(pos));
      decide(pos);
    });
    void locateOnce().then((pos) => {
      mark(pos);
      decide(pos);
    });
    const onShow = () => {
      if (!document.hidden && getGeoPref() === "on") void locateOnce().then(mark);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!pending) setLastDir(dir);
  }, [dir, pending]);
  // 進場：方向決定、畫面第一次畫出來的那一刻播一次
  useLayoutEffect(() => {
    if (!pending) intro();
  }, [pending]);
  const choose = (d: Dir) => {
    if (pending) return;
    switchDir(() => setDir(d), d === "down");
  };

  const routes = computed.map(({ r }) => r);
  const stations = { up: mergedStops(routes, "up"), down: mergedStops(routes, "down") };

  // 三條路線都列出來；今天不行駛的（假日 1 路）也列，點進去看平日班表
  const none = isWeekend ? tr("假日不行駛", "Weekdays only") : tr("平日不行駛", "No weekday service");
  const rows: (BusRouteListItem & { no: string; live: boolean; off: boolean })[] = ROUTE_NOS.map((no) => {
    const today = computed.find(({ r }) => r.no === no);
    const st = today ? routeStatus(today.r, today.c, now) : null;
    const v = vehicles[no] ?? NO_VEHICLES;
    const live = v.count;
    // 圓牌亮藍的條件和路線圖上的圓牌一樣：圖上有畫車（含發車前推定停在起站的）
    const lit = v.spots.up.length + v.spots.down.length > 0;
    const queue = today && st?.running ? today.c.queue : null;
    const title = routeTitle({ no });
    return {
      key: no,
      href: routeHref(no),
      title,
      lead: <RouteBadge no={no} live={lit} off={!st?.running} />,
      label: [title, st ? st.sr : none, queue && tr(`行政大樓排${queue}`, `${queueText(queue).toLowerCase()} at Admin. Building`), live > 0 && tr(`${live} 台車行駛中`, `${live} running`)].filter(Boolean).join(comma()),
      no,
      live: lit,
      off: !st?.running,
      tags: (
        <BusInfoTags>
          <BusInfoTag tone={st?.tone ?? "default"}>{st ? st.long : none}</BusInfoTag>
          {queue && <BusInfoTag>{queueText(queue)}</BusInfoTag>}
          {live > 0 && <BusInfoTag tone="frequency">{tr(`${live} 台行駛中`, `${live} running`)}</BusInfoTag>}
        </BusInfoTags>
      ),
    };
  });

  return (
    <>
      {/* 寬螢幕的頁名靠左，換頁交給左側側邊欄 */}
      <div className="lg:hidden">
        <BusNavigationHeader title={tr("校車在哪裡？", "Where’s the bus?")} action={<LangButton />} />
      </div>
      <h1 className="hidden px-4 pt-6 text-[22px] font-bold leading-tight text-text-primary lg:block">{tr("站點路線圖", "Live map")}</h1>
      {testSlot}
      {/* 手機：單欄由上而下。寬螢幕（lg）：左欄路線圖固定在畫面上，右欄是三條路線 */}
      <main className="flex flex-col gap-4 px-4 pb-4 pt-3 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)] lg:items-start lg:gap-x-6 lg:gap-y-4 lg:pt-4">
        {/* 寬螢幕的連線提示橫跨兩欄放最上面，不把左欄往下推，兩欄卡片頂端才會一直齊平 */}
        <LiveNotice status={liveStatus} className="hidden lg:col-span-2 lg:block lg:empty:hidden" />
        <div className="flex flex-col gap-4 lg:sticky lg:top-3">
        <DirectionSegmentedControl
          label={tr("行駛方向", "Direction")}
          value={dir}
          onChange={choose}
          pending={pending}
          dur={MOTION.dir.dur}
          options={[
            { value: "up", label: tr("去程・上山", "Uphill") },
            { value: "down", label: tr("返程・下山", "Downhill") },
          ]}
          // 另一個方向有車時在它的標籤旁亮小藍點
          busy={busyDirs(Object.values(vehicles))}
          markerOn={autoStop ? dirForStop(autoStop) : undefined}
          marker={
            autoStop && !pending ? (
              <>
                <LocateFixed aria-hidden="true" className="size-3.5 shrink-0 text-accent-text" strokeWidth={2.5} />
                <span className="sr-only">{tr(`（依你的位置：${autoStop}）`, `(based on your location: ${stopName(autoStop)}) `)}</span>
              </>
            ) : null
          }
        />
        <LiveNotice status={liveStatus} className="lg:hidden" />
        <StationRouteMatrix routes={computed} stations={stations} dir={dir} vehicles={vehicles} known={liveStatus === "ok"} now={now} here={here} onDir={choose} pending={pending} />
        </div>

        <div className="flex flex-col gap-4">
        {/* 寬螢幕：標題列和左欄的方向切換器同高（h-9）、同間距（gap-4），兩張卡片的頂端就會齊平 */}
        <section aria-labelledby="routes-title" className="mt-2 flex flex-col gap-3 lg:mt-0 lg:gap-4">
          <SectionTitle id="routes-title" className="lg:h-9 lg:items-center" titleClassName="lg:text-[18px] lg:leading-none">{tr("路線", "Routes")}</SectionTitle>
          {/* 手機與寬螢幕：直列清單；平板直放：橫排三張卡片 */}
          <div className="md:hidden lg:block">
            <BusRouteList items={rows} />
          </div>
          <ul role="list" className="hidden grid-cols-3 gap-3 md:grid lg:hidden">
            {rows.map((it) => {
              return (
                <li key={it.key} className="flex">
                  <a
                    href={it.href}
                    aria-label={it.label}
                    className="numo-card flex w-full flex-col items-start gap-2 px-4 py-3 outline-none transition-shadow duration-200 hover:shadow-[var(--sh-card),0_6px_22px_-4px_#00000033] focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-center gap-2">
                      <RouteBadge no={it.no} live={it.live} off={it.off} size="sm" />
                      <span className="text-base font-bold text-text-secondary">{it.title}</span>
                    </span>
                    {it.tags}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 寬螢幕的「班表與規定」在左側側邊欄 */}
        <div className="lg:hidden">
        <BusRouteList
          items={[
            {
              key: "info",
              href: "#info",
              title: tr("班表與規定", "Timetable & rules"),
              tags: (
                <BusInfoTags>
                  <BusInfoTag>{tr("平日・假日時刻", "All timetables")}</BusInfoTag>
                  <BusInfoTag>{tr("收費", "Fare")}</BusInfoTag>
                  <BusInfoTag>{tr("搭乘對象", "Who can ride")}</BusInfoTag>
                </BusInfoTags>
              ),
            },
          ]}
        />
        </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
