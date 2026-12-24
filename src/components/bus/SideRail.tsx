// 寬螢幕（styles.css 的 lg）左側的收合側邊欄（寬版排版 A2）：
//   站點路線圖 → 三條路線（圓牌，下方是幾分後發車）→ 班表與規定
// 手機與平板直放沒有側邊欄，維持原本的頁首與返回鈕。
import { BookOpen, Route as RouteIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Divider, LinkArea, RouteBadge } from "@/components/ui";
import { comma, tr } from "@/i18n";
import { cn } from "@/lib/utils";
import { LangButton } from "./LangButton";
import { ROUTE_NOS, routeHref, routeStatus } from "./model";
import { routeTitle } from "./realtime";
import type { Vehicles } from "./vehicles";
import type { Route } from "@/data";
import type { Computed } from "@/logic";

export type RailPage = "home" | "info" | `route-${string}`;

type Props = {
  page: RailPage;
  computed: { r: Route; c: Computed }[];
  vehicles: Vehicles;
  now: number;
};

export function SideRail({ page, computed, vehicles, now }: Props) {
  return (
    <nav
      aria-label={tr("主要頁面", "Main pages")}
      className="sticky top-0 flex h-dvh overflow-y-auto [scrollbar-width:none] fold:gap-1.5 w-[84px] shrink-0 flex-col items-center gap-2.5 bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[calc(env(safe-area-inset-top)+22px)] shadow-[inset_-1px_0_0_var(--figma-edge),1px_0_0_#0000000d]"
    >
      <RailLink href="#" label={tr("站點路線圖", "Live map")} on={page === "home"}>
        <RouteIcon className="size-5" strokeWidth={2} aria-hidden="true" />
      </RailLink>
      <Sep />
      {ROUTE_NOS.map((no) => {
        const today = computed.find(({ r }) => r.no === no);
        const st = today ? routeStatus(today.r, today.c, now) : null;
        const v = vehicles[no];
        const lit = !!v && v.spots.up.length + v.spots.down.length > 0;
        return (
          <RailLink key={no} href={routeHref(no)} label={routeTitle({ no })} status={st ? st.sr : tr("今日不行駛", "no service today")} on={page === `route-${no}`} tight>
            <RouteBadge no={no} live={lit} off={!st?.running} size="sm" />
            <span aria-hidden="true" className="text-[11px] font-bold leading-none text-text-secondary tnum">
              {st?.running ? st.short : "—"}
            </span>
          </RailLink>
        );
      })}
      <Sep />
      <RailLink href="#info" label={tr("班表與規定", "Timetable & rules")} on={page === "info"}>
        <BookOpen className="size-5" strokeWidth={2} aria-hidden="true" />
      </RailLink>
      <div className="mb-5 mt-auto">
        <LangButton />
      </div>
    </nav>
  );
}

function RailLink({ href, label, status, on, tight, children }: { href: string; label: string; status?: string; on: boolean; tight?: boolean; children: ReactNode }) {
  return (
    <LinkArea
      href={href}
      aria-label={status ? label + comma() + status : label}
      title={label}
      aria-current={on ? "page" : undefined}
      className={cn(
        "grid min-w-[54px] justify-items-center gap-1 smooth-rail text-text-secondary transition-shadow",
        tight ? "p-[9px]" : "p-[15px]",
        on ? "bg-surface shadow-segment" : "hover:shadow-tag",
      )}
    >
      {children}
    </LinkArea>
  );
}

const Sep = () => <Divider as="span" className="my-1.5 w-8" />;
