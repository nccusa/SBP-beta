// 首頁：「現在」——各站的車在哪、該搭哪個方向、各路線幾分後發車。
// 上半是站點路線圖；下半是三條路線的一行摘要（點進路線頁）與「班表與規定」入口。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LocateFixed } from "lucide-react";
import { BusNavigationHeader } from "@/components/bus/BusNavigationHeader";
import { NO_VEHICLES, busyDirs, type Vehicles } from "@/components/bus/vehicles";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { StationRouteMatrix } from "@/components/bus/StationRouteMatrix";
import { BusInfoTag, BusInfoTags } from "@/components/bus/BusInfoTags";
import { BusRouteList, SectionTitle, type BusRouteListItem } from "@/components/bus/BusRouteList";
import { LiveNotice } from "@/components/bus/LiveNotice";
import { Footer } from "@/components/bus/Footer";
import { RouteBadge } from "@/components/bus/RouteBadge";
import { switchDir } from "@/components/bus/transitions";
import { ROUTE_NOS, routeHref, routeStatus } from "@/components/bus/model";
import { mergedStops, routeTitle } from "@/components/bus/realtime";
import type { Dir, Route } from "@/data";
import type { Live } from "@/live";
import type { Computed } from "@/logic";
import { MARK_METERS, STOP_COORDS, dirForStop, getGeoPref, locateOnce, nearestStop } from "@/geo";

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
};

export function StationsOverview({ computed, isWeekend, now, vehicles, liveStatus, testSlot }: Props) {
  const [dir, setDir] = useState<Dir>(DIR_PARAM ?? "up");
  // 依位置自動選了方向時記下站名，在切換器上顯示小定位圖示
  const [autoStop, setAutoStop] = useState<string | null>(null);
  // 離你最近的站（300 公尺內），在路線圖上標出來；位置只在這支手機上算，不上傳也不儲存
  const [here, setHere] = useState<string | null>(null);
  const manual = useRef(false);
  useEffect(() => {
    let alive = true;
    // first：開頁那一次才自動選方向；之後回到畫面只更新「最近的站」，不在使用者眼前換方向
    const apply = (pos: [number, number] | null, first: boolean) => {
      if (!alive) return;
      setHere(pos && nearestStop(pos, MARK_METERS));
      const stop = pos && nearestStop(pos);
      if (first && stop && !DIR_PARAM && !manual.current) {
        setDir(dirForStop(stop));
        setAutoStop(stop);
      }
    };
    if (AT_PARAM) {
      const pos = STOP_COORDS[AT_PARAM] ?? null;
      apply(pos, true);
      return;
    }
    if (POS_PARAM) {
      apply([Number(POS_PARAM[1]), Number(POS_PARAM[2])], true);
      return;
    }
    // 只有在介紹頁（或班表與規定頁）同意過定位才查位置；拒絕、不支援、逾時都只是不標示
    if (getGeoPref() !== "on") return;
    locateOnce().then((pos) => apply(pos, true));
    const onShow = () => {
      if (!document.hidden && getGeoPref() === "on") locateOnce().then((pos) => apply(pos, false));
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  const choose = (d: Dir) => {
    manual.current = true;
    switchDir(() => {
      setAutoStop(null);
      setDir(d);
    }, d === "down");
  };

  const routes = computed.map(({ r }) => r);
  const stations = { up: mergedStops(routes, "up"), down: mergedStops(routes, "down") };

  // 三條路線都列出來；今天不行駛的（假日 1 路）也列，點進去看平日班表
  const day = isWeekend ? "假日" : "平日";
  const rows: (BusRouteListItem & { no: string; live: boolean; off: boolean })[] = ROUTE_NOS.map((no) => {
    const today = computed.find(({ r }) => r.no === no);
    const st = today ? routeStatus(today.r, today.c, now) : null;
    const v = vehicles[no] ?? NO_VEHICLES;
    const live = v.count;
    // 圓牌亮綠的條件和路線圖上的圓牌一樣：圖上有畫車（含發車前推定停在起站的）
    const lit = v.spots.up.length + v.spots.down.length > 0;
    const queue = today && st?.running ? today.c.queue : null;
    const title = routeTitle({ no });
    return {
      key: no,
      href: routeHref(no),
      title,
      lead: <RouteBadge no={no} live={lit} off={!st?.running} />,
      label: [title, st ? st.sr : `${day}不行駛`, queue && `行政大樓排${queue}`, live > 0 && `${live} 台車行駛中`].filter(Boolean).join("，"),
      no,
      live: lit,
      off: !st?.running,
      tags: (
        <BusInfoTags>
          <BusInfoTag tone={st?.tone ?? "default"}>{st ? st.long : `${day}不行駛`}</BusInfoTag>
          {queue && <BusInfoTag>排{queue}</BusInfoTag>}
          {live > 0 && <BusInfoTag tone="frequency">{live} 台行駛中</BusInfoTag>}
        </BusInfoTags>
      ),
    };
  });

  return (
    <>
      {/* 寬螢幕的頁名靠左，換頁交給左側側邊欄 */}
      <div className="lg:hidden">
        <BusNavigationHeader title="校車在哪裡？" />
      </div>
      <h1 className="hidden px-4 pt-6 text-[22px] font-bold leading-tight text-text-primary lg:block">站點路線圖</h1>
      {testSlot}
      {/* 手機：單欄由上而下。寬螢幕（lg）：左欄路線圖固定在畫面上，右欄是三條路線 */}
      <main className="flex flex-col gap-4 px-4 pb-4 pt-3 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)] lg:items-start lg:gap-x-6 lg:gap-y-4 lg:pt-4">
        {/* 寬螢幕的連線提示橫跨兩欄放最上面，不把左欄往下推，兩欄卡片頂端才會一直齊平 */}
        <LiveNotice status={liveStatus} className="hidden lg:col-span-2 lg:block lg:empty:hidden" />
        <div className="flex flex-col gap-4 lg:sticky lg:top-3">
        <DirectionSegmentedControl
          label="行駛方向"
          value={dir}
          onChange={choose}
          options={[
            { value: "up", label: "去程・上山" },
            { value: "down", label: "返程・下山" },
          ]}
          // 另一個方向有車時在它的標籤旁亮小綠點
          busy={busyDirs(Object.values(vehicles))}
          marker={
            autoStop ? (
              <>
                <LocateFixed aria-hidden="true" className="size-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                <span className="sr-only">（依你的位置：{autoStop}）</span>
              </>
            ) : null
          }
        />
        <LiveNotice status={liveStatus} className="lg:hidden" />
        <StationRouteMatrix routes={computed} stations={stations} dir={dir} vehicles={vehicles} known={liveStatus === "ok"} now={now} here={here} onDir={choose} />
        </div>

        <div className="flex flex-col gap-4">
        {/* 寬螢幕：標題列和左欄的方向切換器同高（h-9）、同間距（gap-4），兩張卡片的頂端就會齊平 */}
        <section aria-labelledby="routes-title" className="mt-2 flex flex-col gap-3 lg:mt-0 lg:gap-4">
          <SectionTitle id="routes-title" className="lg:h-9 lg:items-center" titleClassName="lg:text-[18px] lg:leading-none">路線</SectionTitle>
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
              title: "班表與規定",
              tags: (
                <BusInfoTags>
                  <BusInfoTag>平日・假日時刻</BusInfoTag>
                  <BusInfoTag>收費</BusInfoTag>
                  <BusInfoTag>搭乘對象</BusInfoTag>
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
