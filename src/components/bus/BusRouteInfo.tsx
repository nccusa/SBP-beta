// 路線班表卡（Figma busRouteInfo 1:1713）：服務時間、班距、說明、發車時刻表。
// 同一張卡用在兩個地方：
//   路線頁：只放今日班次與全日班次（Sami 2026-12-14）；服務時間、班距、說明、「行政大樓發車時刻」標題都不放，
//           那些留給班表與規定頁
//   班表與規定頁：有路線圓牌標題（連到路線頁），並用小型路線圖列出上山／下山停靠站
// 起訖站、「不可坐過折返站」不再每張卡各寫一次：前者看停靠站就知道，後者放進共通規定。
import { Fragment, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { Info } from "@/data";
import { dataText, getLang, listSep, stopName, tr } from "@/i18n";
import { timesOf } from "@/logic";
import { Phr } from "./Phr";
import { cn } from "@/lib/utils";
import { DepartureSchedule } from "./DepartureSchedule";
import { RouteBadge } from "./RouteBadge";
import { routeHref } from "./model";
import { routeTitle } from "./realtime";

function InfoRow({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-sm font-bold leading-[1.5] text-text-primary">{k}</dt>
      <dd className="text-sm leading-[1.5] text-text-secondary">{children}</dd>
    </div>
  );
}

/**
 * 停靠站小型路線圖（docs/polish-1-review.md B6）：和首頁路線圖同一種軸線與站點。
 * 每站一列，上山、下山各一條軸；不停的站沒有點，折返站加標籤。畫面給眼睛看，旁白讀下方的文字清單。
 */
function StopsMap({ r }: { r: Info }) {
  const [[upName, up], [downName, down]] = r.path;
  const H = 32;
  const W = getLang() === "en" ? 64 : 44; // 英文的方向名稱比較長
  const cols: [string, string[], string][] = [
    [dataText(upName), up, "↓"],
    [dataText(downName), down, "↑"],
  ];
  return (
    <>
      <div aria-hidden="true" className="grid pt-1" style={{ gridTemplateColumns: `minmax(0,1fr) ${W}px ${W}px` }}>
        <span />
        {cols.map(([n, , arrow]) => (
          <span key={n} className="select-none pb-1 text-center text-[11px] font-bold text-text-secondary">
            {n} {arrow}
          </span>
        ))}
        {up.map((s, i) => (
          <div key={s} className="contents">
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-text-primary" style={{ height: H }}>
              <span className={cn(getLang() === "en" ? "line-clamp-2 text-[13px] leading-tight" : "truncate", s === r.turn && "font-bold")}>{stopName(s)}</span>
              {s === r.turn && <span className="shrink-0 select-none rounded-full border border-edge bg-surface px-1.5 py-0.5 text-[10px] font-medium leading-none text-text-secondary shadow-tag">{tr("折返", "Last stop")}</span>}
            </span>
            {cols.map(([n, list]) => {
              const idx = list.map((x) => up.indexOf(x));
              const lo = Math.min(...idx);
              const hi = Math.max(...idx);
              return (
                <span key={n} className="relative" style={{ height: H }}>
                  {/* 軌道從頭到尾只畫一條：逐站分段畫的話，不停的站沒有圓點蓋住，會露出兩段的圓頭 */}
                  {i === lo && <span className="absolute left-1/2 top-1/2 w-1 -translate-x-1/2 rounded-full bg-surface shadow-dimple" style={{ height: (hi - lo) * H }} />}
                  {list.includes(s) && <span className="absolute left-1/2 top-1/2 z-[1] size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface shadow-dimple" />}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <span className="sr-only">
        {cols.map(([n, list]) => tr(`${n}：${list.join("、")}。`, `${n}: ${list.map(stopName).join(listSep())}. `)).join("")}
        {tr(`折返站：${r.turn}。`, `Turnaround stop: ${stopName(r.turn)}.`)}
      </span>
    </>
  );
}

type Props = {
  r: Info;
  now: number;
  /** 看的是今天的班表：標出下一班與已過的班次 */
  live: boolean;
  /** 班表與規定頁：顯示路線標題與停靠站 */
  overview?: boolean;
  /** 路線頁：卡片內的標題（例如「班表」），標題不放在卡片外 */
  heading?: string;
};

export function BusRouteInfo({ r, now, live, overview, heading }: Props) {
  const schedule = (
    <DepartureSchedule
      times={r.timesFrom ? timesOf(r.timesFrom) : undefined}
      hours={r.hours}
      peaks={r.peaks}
      freq={r.freq}
      now={now}
      live={live}
    />
  );
  const title = routeTitle(r);

  if (!overview)
    return (
      <section aria-label={tr(`${title}班表`, `${title} timetable`)} className="numo-card grid gap-3 px-5 py-5">
        {heading && <h2 className="text-title3 text-text-primary">{heading}</h2>}
        {schedule}
      </section>
    );

  const rows: { k: string; body: ReactNode }[] = [
    {
      k: tr("服務時間", "Service hours"),
      body: (
        <>
          <span className="whitespace-nowrap">{dataText(r.days)}</span> <span className="whitespace-nowrap tnum">{r.hours[0]}–{r.hours[1]}</span>
        </>
      ),
    },
  ];
  rows.push({ k: tr("停靠站", "Stops"), body: <StopsMap r={r} /> });
  if (r.freq) rows.push({ k: tr("發車班距", "Frequency"), body: r.freq.map(([k, v]) => <span key={k} className="block">{dataText(k)}{tr("：", ": ")}{dataText(v)}</span>) });
  if (r.freqNote) rows.push({ k: tr("晚間班距", "Evening frequency"), body: r.freqNote.map((f) => <span key={f} className="block"><Phr text={dataText(f)} /></span>) });
  if (r.note) rows.push({ k: tr("說明", "Notes"), body: <Phr text={dataText(r.note)} /> });

  return (
    <section aria-labelledby={`info-${r.id}`} className="numo-card grid gap-3 px-5 py-5">
      <a href={routeHref(r.no)} className="-mx-1 flex select-none items-center gap-3 rounded-2xl px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <RouteBadge no={r.no} />
        <h3 id={`info-${r.id}`} className="flex-1 text-title3 text-text-primary">
          {title}
        </h3>
        <span className="flex items-center text-xs font-medium text-text-secondary">
          {tr("即時動態", "Live")}
          <ChevronRight className="size-4" aria-hidden="true" />
        </span>
      </a>
      <dl className="grid gap-3">
        {rows.map((row) => (
          <Fragment key={row.k}>
            <div aria-hidden="true" className="numo-divider" />
            <InfoRow k={row.k}>{row.body}</InfoRow>
          </Fragment>
        ))}
        <div aria-hidden="true" className="numo-divider" />
        <div className="grid gap-2">
          <dt className="text-sm font-bold leading-[1.5] text-text-primary">{r.peaks ? tr("發車時段", "Departure periods") : tr("行政大樓發車時刻", "Departures from Admin. Building")}</dt>
          <dd>{schedule}</dd>
        </div>
      </dl>
    </section>
  );
}
