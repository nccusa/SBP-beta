// Figma stationListWithProgress（1:962）：左側路線軸＋車輛位置，右側每站一列站名＋狀態膠囊
//
// 版面照 Figma：每列 58px、列間 10px＋2px 分隔線＋10px，所以相鄰兩站中心相距 80px。
// Figma 的 busRouteProgress 是固定 4 站的 SVG；本專案各路線站數不同，改用同樣的內凹陰影以 CSS 逐站組出。
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Cars } from "./BusMarker";
import { ArrivalSlot, type Arrival } from "./ArrivalStatus";
import { FADE } from "./motion";
import { TUNING } from "./tuning";
import { MARK_TEXT, marksOf, type BusSpot, type Mark } from "./realtime";

export const ROW = 58; // 一列的高度
const CENTER = ROW / 2; // 站點中心
const STEP_GAP = 22; // 列間：10 + 分隔線 2 + 10
const STEP = ROW + STEP_GAP; // 相鄰兩站中心的距離
const RAIL_X = 15; // 軸線左緣（20px 站點置中於 x=17）
const PAD = { x: 16, top: 20, bottom: 16 };

export type Departure = { big: string; small?: string; sr?: string };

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
};

export const ARRIVAL = { stop: "active", arriving: "arriving", soon: "pale" } as const satisfies Record<Mark, Arrival["tone"]>;

/** 整張清單的高度（含內距）：換方向時卡片高度要跟著變 */
export const listHeight = (n: number) => PAD.top + PAD.bottom + n * ROW + (n - 1) * STEP_GAP;

export function StationListWithProgress({ stops, spots, known, departure, firstSub, turnIndex, label }: Props) {
  const marks = marksOf(stops.length, spots);
  const ys = stops.map((_, i) => i * STEP);

  return (
    <ol role="list" aria-label={label} className="relative" style={{ padding: `${PAD.top}px ${PAD.x}px ${PAD.bottom}px` }}>
      {/* 整條路線軸：一段連續的內凹線，從第一站中心到最後一站中心 */}
      <span
        aria-hidden="true"
        className="absolute w-1 rounded-full bg-surface shadow-dimple"
        style={{ left: PAD.x + RAIL_X, top: PAD.top + CENTER, height: (stops.length - 1) * STEP }}
      />
      {stops.map((name, i) => {
        const mark = marks[i];
        const arrival: Arrival | null = mark
          ? { tone: ARRIVAL[mark], big: MARK_TEXT[mark], sr: "公車" }
          : i === 0 && departure
            ? { tone: "idle", ...departure }
            : null;
        return (
          <li key={`${i}-${name}`} className="relative flex gap-2.5">
            <div aria-hidden="true" className="relative w-[63px] shrink-0">
              <StopDot mark={mark} className="absolute z-[1]" style={{ left: RAIL_X - 8, top: CENTER - 10 }} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1 py-1 ps-2" style={{ height: ROW }}>
                <span className="grid min-w-0 leading-[1.5]">
                  <span className="truncate text-base font-bold text-text-primary">{name}</span>
                  {i === turnIndex && <span className="sr-only">（折返站）</span>}
                  {i === 0 && firstSub}
                </span>
                <ArrivalSlot value={arrival} />
              </div>
              {i < stops.length - 1 && <div aria-hidden="true" className="numo-divider my-2.5" />}
            </div>
          </li>
        );
      })}
      <li aria-hidden="true" className="contents">
        <div className="pointer-events-none absolute w-1" style={{ left: PAD.x + RAIL_X, top: PAD.top + CENTER }}>
          <Cars spots={spots} ys={ys} known={known} />
        </div>
      </li>
    </ol>
  );
}

/** Figma realtimeBusState：站點的內凹圓點；車正開往這一站時亮綠 2（和首頁路線圖一致） */
/** 和車、膠囊同一刻換，不延遲 */
export function StopDot({ mark, className, style }: { mark?: Mark; className?: string; style?: CSSProperties }) {
  // 進站中：綠 2 亮點；將進站（預計抵達）：淡綠，淡入時間與延遲用 tuning 的值；其他：內凹灰點
  const on = mark === "arriving";
  const pale = mark === "soon";
  return (
    <span
      className={cn(
        "size-5 rounded-full transition-[background-color,box-shadow,opacity]",
        on && "bg-primary-light shadow-[0_0_8px_var(--color-primary-light)]",
        pale && "bg-primary-light/70 shadow-[0_0_6px_var(--color-primary-light)]",
        !on && !pale && "bg-surface shadow-dimple",
        className,
      )}
      // 淡綠的淡入與淡出都用 paleFade：車到站、下一站淡綠消失時，和線收回同步淡掉，不會突然跳不見
      style={{ ...style, transitionDuration: `${on ? FADE : TUNING.paleFade}ms`, transitionDelay: pale ? `${TUNING.paleDelay}ms` : undefined }}
    />
  );
}
