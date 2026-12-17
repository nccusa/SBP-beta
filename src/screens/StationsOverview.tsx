// 首頁：「現在」——各站的車在哪、該搭哪個方向、各路線幾分後發車。
// 上半是站點路線圖；下半是三條路線的一行摘要（點進路線頁）與「班表與規定」入口。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LocateFixed } from "lucide-react";
import { BusNavigationHeader } from "@/components/bus/BusNavigationHeader";
import { NO_VEHICLES, busyDirs, type Vehicles } from "@/components/bus/vehicles";
import type { Etas } from "@/eta";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { StationRouteMatrix } from "@/components/bus/StationRouteMatrix";
import { BusInfoTag, BusInfoTags } from "@/components/bus/BusInfoTags";
import { BusRouteList, SectionTitle, type BusRouteListItem } from "@/components/bus/BusRouteList";
import { LiveNotice } from "@/components/bus/LiveNotice";
import { Footer } from "@/components/bus/Footer";
import { RouteBadge } from "@/components/bus/RouteBadge";
import { BusRouteRealtime } from "@/screens/BusRouteRealtime";
import { cn } from "@/lib/utils";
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
  /** 預計到站（eta.ts），只給右欄路線頁 */
  etas?: Record<string, Etas>;
  testMins?: number;
  liveStatus: Live["status"];
  testSlot?: ReactNode;
  /** 寬螢幕：右欄顯示的路線；手機與平板直放沒有右欄 */
  selected?: string;
};

export function StationsOverview({ computed, isWeekend, now, vehicles, etas, testMins, liveStatus, testSlot, selected }: Props) {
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
    setAutoStop(null);
    setDir(d);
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
      <BusNavigationHeader title="校車在哪裡？" />
      {testSlot}
      {/* 手機：單欄由上而下。寬螢幕（lg）：左欄路線圖固定在畫面上，右欄是路線摘要與選取路線 */}
      <main className="flex flex-col gap-4 px-4 pb-4 pt-3 lg:grid lg:grid-cols-[minmax(400px,500px)_minmax(0,1fr)] lg:items-start lg:gap-x-8 lg:px-6">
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
        <LiveNotice status={liveStatus} />
        <StationRouteMatrix routes={computed} stations={stations} dir={dir} vehicles={vehicles} known={liveStatus === "ok"} now={now} here={here} onDir={choose} />
        </div>

        <div className="flex flex-col gap-4">
        <section aria-labelledby="routes-title" className="mt-2 flex flex-col gap-3 lg:mt-0">
          <SectionTitle id="routes-title">路線</SectionTitle>
          {/* 手機：直列清單；平板與寬螢幕：橫排三張卡片（寬螢幕點了在右欄切換，不換頁） */}
          <div className="md:hidden">
            <BusRouteList items={rows} />
          </div>
          <ul role="list" className="hidden grid-cols-3 gap-3 md:grid">
            {rows.map((it) => {
              const on = selected === it.no;
              return (
                <li key={it.key} className="flex">
                  <a
                    href={it.href}
                    aria-label={it.label}
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "numo-card flex w-full flex-col items-start gap-2 px-4 py-3 transition-shadow duration-200 hover:shadow-[0_2px_24px_#00000055] focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "outline-2 -outline-offset-1 outline-solid outline-primary" : "outline-none",
                    )}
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

        {/* 寬螢幕右欄：選取路線的即時與班表（就是手機的路線頁，換個位置） */}
        {selected && (
          <div className="hidden lg:block">
            <BusRouteRealtime
              key={selected}
              embedded
              no={selected}
              today={computed.find(({ r }) => r.no === selected)}
              now={now}
              isWeekend={isWeekend}
              vehicles={vehicles[selected] ?? NO_VEHICLES}
              etas={etas?.[selected]}
              testMins={testMins}
              liveStatus={liveStatus}
            />
          </div>
        )}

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
      </main>
      <Footer />
    </>
  );
}
