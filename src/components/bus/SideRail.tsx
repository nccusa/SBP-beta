// 寬螢幕（≥ 1024px）左側的收合側邊欄（寬版排版 A2）：
//   站點路線圖 → 三條路線（圓牌，下方是幾分後發車）→ 班表與規定
// 手機與平板直放沒有側邊欄，維持原本的頁首與返回鈕。
import { BookOpen, Route as RouteIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ROUTE_NOS, routeHref, routeStatus } from "./model";
import { routeTitle } from "./realtime";
import { RouteBadge } from "./RouteBadge";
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
      aria-label="主要頁面"
      // 換頁時自成一層，不跟著內容淡出淡入
      style={{ viewTransitionName: "side-rail" }}
      className="sticky top-0 flex h-dvh w-[84px] shrink-0 flex-col items-center gap-2.5 bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[calc(env(safe-area-inset-top)+22px)] shadow-[inset_-1px_0_0_var(--figma-edge),1px_0_0_#0000000d]"
    >
      <RailLink href="#" label="站點路線圖" on={page === "home"}>
        <RouteIcon className="size-5" strokeWidth={2} aria-hidden="true" />
      </RailLink>
      <Sep />
      {ROUTE_NOS.map((no) => {
        const today = computed.find(({ r }) => r.no === no);
        const st = today ? routeStatus(today.r, today.c, now) : null;
        const v = vehicles[no];
        const lit = !!v && v.spots.up.length + v.spots.down.length > 0;
        return (
          <RailLink key={no} href={routeHref(no)} label={`${routeTitle({ no })}，${st ? st.sr : "今日不行駛"}`} on={page === `route-${no}`} tight>
            <RouteBadge no={no} live={lit} off={!st?.running} size="sm" />
            <span aria-hidden="true" className="text-[11px] font-bold leading-none text-text-secondary tnum">
              {st?.running ? st.short : "—"}
            </span>
          </RailLink>
        );
      })}
      <Sep />
      <RailLink href="#info" label="班表與規定" on={page === "info"}>
        <BookOpen className="size-5" strokeWidth={2} aria-hidden="true" />
      </RailLink>
    </nav>
  );
}

function RailLink({ href, label, on, tight, children }: { href: string; label: string; on: boolean; tight?: boolean; children: ReactNode }) {
  return (
    <a
      href={href}
      aria-label={label}
      title={label.split("，")[0]}
      aria-current={on ? "page" : undefined}
      className={cn(
        "grid min-w-[52px] justify-items-center gap-1 rounded-[18px] border text-text-secondary outline-none transition-shadow duration-200 focus-visible:ring-2 focus-visible:ring-ring",
        tight ? "px-2 py-2" : "p-3.5",
        on ? "border-edge bg-surface shadow-segment" : "border-transparent hover:shadow-tag",
      )}
    >
      {children}
    </a>
  );
}

const Sep = () => <span aria-hidden="true" className="numo-divider my-1.5 w-8" />;
