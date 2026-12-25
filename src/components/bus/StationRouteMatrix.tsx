// 站點路線圖（MVP）：以站點為主體，每站一列、站名在左；右邊並排各路線的垂直路線軸（Figma 的內凹軌道＋站點圓點），
// 像一張路線圖而不是表格：沒有格線、表頭或欄框，對齊只靠固定行高與軸線位置。
// 車輛狀態盡量用畫面元素表達，只有軸線頂端的路線圓牌下保留「幾分後發車」的短數字。
//
// 版面：CSS grid 只用來定位（每列等高 ROW）；每條路線的軸線與標示畫在一個絕對定位的覆蓋層，
// 用 gridColumn／gridRow 對齊到那條軸。旁白讀的是站點清單，每站列出各路線狀態（sr-only），覆蓋層對旁白隱藏。
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { Card, LinkArea, RouteBadge } from "@/components/ui";
import type { Dir, Route } from "@/data";
import { busCount, comma, getLang, stopName, tr } from "@/i18n";
import type { Computed } from "@/logic";
import type { Vehicles } from "./vehicles";
import { cn } from "@/lib/utils";
import { groupSpots, markText, marksOf, stopsOf, type BusSpot, type Mark } from "./realtime";
import { routeHref, routeStatus } from "./model";
import { Cars } from "./BusMarker";
import { RoutePages } from "./RoutePages";
import { Digits } from "./Digits";
import { markHere } from "./transitions";
import { FADE } from "./motion";
import { TUNING } from "./tuning";

const ROW = 52; // 每列高度
const COL = 60; // 每條路線欄寬
const C = ROW / 2; // 站點中心
const DOT = 14; // 一般站點圓點
const PAD_B = 12; // 卡片下緣內距
const ICON = 20; // 站名左邊預留給「離你最近的站」定位圖示的寬度

type Props = {
  routes: { r: Route; c: Computed }[];
  /** 兩個方向的列順序（realtime.ts mergedStops）；down 給空陣列就只有一個方向（介紹頁） */
  stations: Record<Dir, string[]>;
  dir: Dir;
  /** 已整理好的車輛位置（vehicles.ts），和路線頁、路線摘要讀同一份 */
  vehicles: Vehicles;
  /** 有沒有即時資料；沒有時旁白不能說「目前沒有車」 */
  known: boolean;
  now: number;
  /** 離使用者最近的站（有同意定位、且在 300 公尺內才有） */
  here?: string | null;
  /** 方向被滑動換掉時回報（去程、返程的切換器在外面，由它決定） */
  onDir?: (d: Dir) => void;
  /** 還在等定位決定方向：先留好位置，不畫站名與車（免得先畫去程再換成返程） */
  pending?: boolean;
};

export function StationRouteMatrix({ routes, stations, dir, vehicles, known, now, here, onDir, pending }: Props) {
  // 英文站名比較長：窄手機把路線欄縮一點，寬度讓給站名
  const grid: CSSProperties = { gridTemplateColumns: `minmax(0,1fr) repeat(${routes.length}, ${getLang() === "en" ? `clamp(50px, 15.5vw, ${COL}px)` : `${COL}px`})` };
  // 定位比畫面晚到時，標示出現要看得出是剛找到的；和畫面一起出現就不用
  const drawn = useRef(false);
  useLayoutEffect(() => {
    if (here && drawn.current) markHere();
    drawn.current = !pending;
  }, [here, pending]);
  // 路線圓牌：放在各自軸線的頂端，點了看該路線詳細。兩個方向共用同一組，每一張卡都有一份
  const badges = (d: Dir) => (
    <div className="grid px-3 pb-2" style={grid}>
      <span aria-hidden="true" />
      {routes.map(({ r, c }) => {
        const head = routeStatus(r, c, now);
        return (
          <span key={r.id} data-lane className="grid justify-items-center gap-1">
            <LinkArea href={routeHref(r.no)} className="rounded-full">
              <RouteBadge no={r.no} live={!!vehicles[r.no]?.spots[d].length} off={!head.running} />
              <span className="sr-only">{[tr(`${r.no} 路`, `Route ${r.no}`), head.sr, tr("看詳細", "see details")].join(comma())}</span>
            </LinkArea>
            <span aria-hidden="true" className="text-sm font-bold leading-none text-text-secondary tnum">
              <Digits>{head.short}</Digits>
            </span>
          </span>
        );
      })}
    </div>
  );
  // 去程、返程兩頁，由上面的切換器決定顯示哪一頁（沒有滑動）
  const slide = (d: Dir) => ({
    value: d,
    label: d === "up" ? tr("去程", "Uphill") : tr("返程", "Downhill"),
    busy: false,
    node: (
      <Card className="pt-4">
        {badges(d)}
        <div className={pending ? "invisible" : undefined}>
        <Chart routes={routes} stations={stations[d]} dir={d} vehicles={vehicles} known={known} here={here} grid={grid} />
        </div>
      </Card>
    ),
  });
  const slides = stations.down.length ? [slide("up"), slide("down")] : [slide("up")];
  return <RoutePages slides={slides} value={dir} onChange={(v) => onDir?.(v as Dir)} hideControl flush />;
}

/** 一個方向的站點與各路線軸 */
function Chart({ routes, stations, dir, vehicles, known, here, grid }: Omit<Props, "stations" | "now" | "pending"> & { stations: string[]; grid: CSSProperties }) {
  const cols = routes.map(({ r, c }) => {
    const list = stopsOf(r, dir);
    const rows = list.map((s) => stations.indexOf(s));
    const spots = vehicles[r.no]?.spots[dir] ?? [];
    const marks = marksOf(list.length, spots);
    // 每一列的狀態（以合併後的列索引）
    const state = new Map<number, Mark>();
    marks.forEach((m, k) => m && state.set(rows[k], m));
    const moving = new Map<number, number>(); // 從第幾列出發 → 車數
    const atStop = new Map<number, number>();
    for (const g of groupSpots(spots)) (g.onStop ? atStop : moving).set(rows[g.at], g.count);
    return { r, c, list, rows, state, atStop, moving, spots };
  });
  return (
    <div className="relative grid px-3" style={{ ...grid, paddingBottom: PAD_B }}>
      {/* 站點：每站一列 */}
      <ol role="list" aria-label={dir === "up" ? tr("去程各站即時動態", "Live status by stop, uphill") : tr("返程各站即時動態", "Live status by stop, downhill")} className="contents">
        {stations.map((s, i) => (
          <li key={s} className="contents">
            <span className="flex items-center ps-1 pe-2 text-sm font-bold leading-tight text-text-primary" style={{ gridRow: i + 1, gridColumn: 1, height: ROW }}>
              {/* 每一站左邊都預留定位圖示的位置（ICON），所以有沒有標示，站名的起點都一樣 */}
              <span data-swap="name" className="relative flex min-w-0 items-center" style={{ paddingInlineStart: ICON }}>
                {s === here && (
                  <>
                    {/* 藍底是墊在後面的一層，不佔位置，不會推動站名 */}
                    <span
                      aria-hidden="true"
                      data-here
                      className="absolute -inset-y-1 -start-1 -end-2 origin-left rounded-full border border-edge bg-next shadow-tag"
                    />
                    {/* 圖示和標籤左端的半圓同心：上、下、外側都離邊緣約 7px */}
                    <LocationArrow className="absolute start-[1.5px] size-3.5 text-text-primary" />
                  </>
                )}
                <span className={cn("relative", getLang() === "en" ? "line-clamp-3 text-start text-[13px]" : "line-clamp-2")}>{stopName(s)}</span>
                {s === here && <span className="sr-only">{tr("（離你最近的站）", " (nearest to you)")}</span>}
              </span>
            </span>
            {cols.map(({ r, list, state, atStop, moving }) => {
              const served = list.includes(s);
              const m = state.get(i);
              const sr = !served
                ? tr("不停", "does not stop here")
                : [atStop.get(i) ? `${markText("stop")}${atStop.get(i)! > 1 ? ` ${busCount(atStop.get(i)!)}` : ""}` : m === "soon" ? markText("soon") : "", moving.get(i) ? tr("有車駛往下一站", "bus heading to the next stop") : ""]
                    .filter(Boolean)
                    .join(comma()) || (known ? tr("停靠站，目前沒有車", "no bus right now") : tr("停靠站，沒有即時位置", "no live position"));
              return (
                <span key={r.id} className="sr-only">
                  {tr(`，${r.no} 路${sr}`, `, Route ${r.no}: ${sr}`)}
                </span>
              );
            })}
          </li>
        ))}
      </ol>

      {/* 每條路線的軸線與車輛（覆蓋層） */}
      {cols.map(({ r, c, rows, state, spots }, k) => (
        <div
          key={r.id}
          data-lane
          aria-hidden="true"
          className="pointer-events-none relative"
          style={{ gridColumn: k + 2, gridRow: `1 / span ${stations.length}`, height: stations.length * ROW }}
        >
          <RouteRail rows={rows} state={state} spots={spots} known={known} closed={c.isClosed} />
        </div>
      ))}
    </div>
  );
}

/** 站的中心 y（以覆蓋層頂端為 0） */
const yOf = (row: number) => row * ROW + C;

/** 一條路線的軸線、站點與車 */
function RouteRail({ rows, state, spots, known, closed }: { rows: number[]; state: Map<number, Mark>; spots: BusSpot[]; known: boolean; closed: boolean }) {
  const ys = rows.map(yOf);
  const faded = !spots.length;
  return (
    <div className={cn("absolute inset-0 transition-opacity", faded && (closed ? "opacity-35" : "opacity-60"))} style={{ transitionDuration: `${FADE}ms` }}>
      {/* 軌道：起訖站之間，沒停的站只有線穿過 */}
      <span data-track className="absolute origin-top left-1/2 w-1 -translate-x-1/2 rounded-full bg-surface shadow-dimple" style={{ top: ys[0], height: ys[ys.length - 1] - ys[0] }} />
      {/* 站點；車正開往的下一站是淡藍（將進站） */}
      {rows.map((row) => (
        <StationDot key={row} top={yOf(row)} mark={state.get(row)} />
      ))}
      <Cars spots={spots} ys={ys} known={known} />
    </div>
  );
}

function StationDot({ top, mark }: { top: number; mark?: Mark }) {
  // 和路線頁、示範頁同一種畫法：不透明灰點＋不透明淡藍圓整顆淡入淡出；灰點蓋住藍線端點
  const pale = mark === "soon";
  return (
    <span data-node={mark ?? ""} className="absolute left-1/2 z-[1]" style={{ top: top - DOT / 2, width: DOT, height: DOT, marginLeft: -DOT / 2 }}>
      <span className="absolute inset-0 rounded-full bg-surface shadow-dimple" />
      <span
        className="absolute inset-0 rounded-full stop-pale transition-opacity motion-reduce:transition-none"
        style={{ opacity: pale ? 1 : 0, transitionDuration: `${TUNING.paleFade}ms`, transitionDelay: pale ? `${TUNING.paleDelay}ms` : "0ms" }}
      />
    </span>
  );
}

/** 離你最近的站：iOS location.fill 風格的圓角定位箭頭，深灰（不用藍色，避免和車的藍點混淆） */
function LocationArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={className}>
      <path
        d="M13.6 2.4 2.9 6.9c-.7.3-.6 1.3.1 1.5l4 1 1 4c.2.7 1.2.8 1.5.1l4.5-10.7c.3-.5-.2-1-.4-.4Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

