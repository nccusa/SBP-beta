// Figma stationListWithProgress（1:962）：左側路線軸＋車輛位置，右側每站一列站名＋狀態膠囊
//
// 版面照 Figma：每列 58px、列間 10px＋2px 分隔線＋10px，所以相鄰兩站中心相距 80px。
// Figma 的 busRouteProgress 是固定 4 站的 SVG；本專案各路線站數不同，改用同樣的內凹陰影以 CSS 逐站組出。
import type { CSSProperties, ReactNode } from "react";
import { Divider } from "@/components/ui";
import { cn } from "@/lib/utils";
import { Cars } from "./BusMarker";
import { BusTypeIndicator, TAG_DOCK, TAG_GAP, TAG_MAX_W } from "./BusTypeIndicator";
import { ArrivalSlot, type Arrival } from "./ArrivalStatus";
import { TUNING } from "./tuning";
import { markText, marksOf, type BusSpot, type Mark } from "./realtime";
import { etaText } from "@/eta";
import { getLang, stopName, tr } from "@/i18n";

export const ROW = 58; // 一列的高度
const CENTER = ROW / 2; // 站點中心
const STEP_GAP = 22; // 列間：10 + 分隔線 2 + 10
const STEP = ROW + STEP_GAP; // 相鄰兩站中心的距離
const RAIL_X = 15; // 軸線左緣（20px 站點置中於 x=17）
const PAD = { x: 16, top: 20, bottom: 16 };
const COL_GAP = 10; // 軸線欄和站名欄（分隔線的起點）之間
const NAME_PAD = 8; // 站名比分隔線再內縮
// 軸線欄的寬度：停靠時最寬的標籤右緣到站名剛好留 TAG_GAP（Figma 是 63，只放得下一台車的標籤）
const RAIL_W = Math.ceil(RAIL_X + 2 + TAG_DOCK + TAG_MAX_W + TAG_GAP - COL_GAP - NAME_PAD);

export type Departure = { big: string; small?: string; sr?: string; /** 末班已過、今日停駛：Figma No Service */ off?: boolean };

type Props = {
  stops: string[];
  spots: BusSpot[];
  known: boolean;
  /** 第一站右側要顯示的發車資訊（沒有車時才顯示） */
  departure?: Departure;
  /** 第一站站名下方的補充（行政大樓的排隊位置） */
  firstSub?: ReactNode;
  /** 折返站的索引 */
  turnIndex?: number;
  label: string;
  /** 每站的預計抵達時刻（eta.ts，臺北時間當天第幾秒）；null 不顯示 */
  etas?: (number | null)[];
  /** 現在（臺北時間當天第幾秒） */
  sec?: number;
};

/** 下一站剩幾秒內改顯示「進站中」 */
export const ARRIVING_SEC = 60;

export const ARRIVAL = { stop: "active", soon: "pale" } as const satisfies Record<Mark, Arrival["tone"]>;

/** 整張清單的高度（含內距）：換方向時卡片高度要跟著變 */
export const listHeight = (n: number) => PAD.top + PAD.bottom + n * ROW + (n - 1) * STEP_GAP;

export function StationListWithProgress({ stops, spots, known, departure, firstSub, turnIndex, label, etas, sec = 0 }: Props) {
  const marks = marksOf(stops.length, spots);
  // Figma arrivalStatus 的標註：Current＝車停在這站、或行駛中的車最近的下一站；Next＝Current 的下一站
  const current = new Set(spots.map((s) => (s.onStop ? s.at : s.at + 1)));
  const next = (i: number) => !current.has(i) && current.has(i - 1);
  const bus = tr("公車", "Bus: ");
  const ys = stops.map((_, i) => i * STEP);

  return (
    <ol role="list" aria-label={label} className="relative" style={{ padding: `${PAD.top}px ${PAD.x}px ${PAD.bottom}px` }}>
      {/* 整條路線軸：一段連續的內凹線，從第一站中心到最後一站中心 */}
      <span
        aria-hidden="true"
        data-track
        className="absolute w-1 origin-top rounded-full bg-surface shadow-dimple"
        style={{ left: PAD.x + RAIL_X, top: PAD.top + CENTER, height: (stops.length - 1) * STEP }}
      />
      {stops.map((name, i) => {
        const mark = marks[i];
        // 預計到站只顯示時間；淡藍（將進站）只給車的下一站，其他站灰色
        const eta = etas?.[i];
        const time = eta != null ? { ...etaText(eta, sec), sr: tr("公車預計 ", "Bus expected: ") } : null;
        const arrival: Arrival | null =
          mark === "stop"
            ? { tone: ARRIVAL.stop, big: markText("stop"), sr: bus }
            : mark === "soon" && current.has(i)
              ? eta != null && eta - sec <= ARRIVING_SEC
                ? // 下一站的預計時間只剩一分鐘內（或已經過了、車還沒進站）：直接換成「進站中」，不顯示「1 分」
                  { tone: "arriving", big: tr("進站中", "Arriving"), sr: bus }
                : time
                  ? { tone: "active", ...time }
                  : { tone: "active", big: markText("soon"), sr: bus }
              : mark === "soon" || (next(i) && time)
                ? time
                  ? { tone: ARRIVAL.soon, ...time }
                  : { tone: ARRIVAL.soon, big: markText("soon"), sr: bus }
                : i === 0 && departure
                  ? { tone: departure.off ? "off" : "idle", ...departure }
                  : time && known
                    ? { tone: "idle", ...time }
                    : null;
        return (
          <li key={`${i}-${name}`} className="relative flex" style={{ gap: COL_GAP }}>
            <div aria-hidden="true" className="relative shrink-0" style={{ width: RAIL_W }}>
              <StopDot mark={mark} className="absolute z-[1]" style={{ left: RAIL_X - 8, top: CENTER - 10 }} />
            </div>
            <div className="min-w-0 flex-1">
              <div data-swap="row" className="flex items-center justify-between gap-1 py-1" style={{ height: ROW, paddingInlineStart: NAME_PAD }}>
                <span className="grid min-w-0 leading-[1.5]">
                  <span className={cn("font-bold text-text-primary", getLang() === "en" ? "line-clamp-2 text-sm leading-tight" : "truncate text-base")}>{stopName(name)}</span>
                  {i === turnIndex && <span className="sr-only">{tr("（折返站）", " (turnaround)")}</span>}
                  {i === 0 && firstSub}
                </span>
                <ArrivalSlot value={arrival} />
              </div>
              {i < stops.length - 1 && <Divider className="my-2.5" />}
            </div>
          </li>
        );
      })}
      <li aria-hidden="true" className="contents">
        <div className="pointer-events-none absolute w-1" style={{ left: PAD.x + RAIL_X, top: PAD.top + CENTER }}>
          <Cars spots={spots} ys={ys} known={known} dot={20} tag={(n) => <BusTypeIndicator count={n} />} />
        </div>
      </li>
    </ol>
  );
}

/** Figma realtimeBusState：站點的內凹圓點；車正開往這一站（將進站）時淡藍（和首頁路線圖一致） */
export function StopDot({ mark, className, style }: { mark?: Mark; className?: string; style?: CSSProperties }) {
  // 和示範頁同一種畫法：底下是不透明的內凹灰點，上面疊一顆不透明的淡藍圓，整顆淡入淡出（不用半透明色）。
  // 灰點會蓋住藍線的端點（藍線畫在站點底下）。停靠的藍點由車畫，疊在這上面。
  const pale = mark === "soon";
  return (
    <span data-node={mark ?? ""} className={cn("relative size-5", className)} style={style}>
      <span className="absolute inset-0 rounded-full bg-surface shadow-dimple" />
      <span
        className="absolute inset-0 rounded-full stop-pale transition-opacity motion-reduce:transition-none"
        // 淡入、淡出都用 paleFade；淡入的延遲用 paleDelay
        style={{ opacity: pale ? 1 : 0, transitionDuration: `${TUNING.paleFade}ms`, transitionDelay: pale ? `${TUNING.paleDelay}ms` : "0ms" }}
      />
    </span>
  );
}
