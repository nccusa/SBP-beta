// Figma busRouteList（1:888）：一張卡片裝多列 realtimeBusRow，列之間用新擬態分隔線
import { Fragment, type ReactNode } from "react";
import chevronRight from "@/assets/bus/chevron-right.svg";
import { cn } from "@/lib/utils";

export type BusRouteListItem = {
  key: string;
  href: string;
  title: string;
  /** 標題左邊的圖示（例如路線圓牌） */
  lead?: ReactNode;
  /** 標題下的 busInfoTags */
  tags?: ReactNode;
  /** 給旁白的完整說明 */
  label?: string;
};

export function BusRouteList({ items }: { items: BusRouteListItem[] }) {
  return (
    <ul role="list" className="numo-card flex flex-col gap-2.5 px-6 py-4">
      {items.map((it, i) => (
        <Fragment key={it.key}>
          {i > 0 && <li aria-hidden="true" className="numo-divider" />}
          <li>
            <a
              href={it.href}
              aria-label={it.label}
              className="flex min-h-[86px] items-center justify-between gap-3 rounded-2xl py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-3">
                {it.lead}
                <span className="flex min-w-0 flex-col items-start gap-1">
                  <span className="text-xl font-bold leading-[1.5] text-text-secondary">{it.title}</span>
                  {it.tags}
                </span>
              </span>
              <img src={chevronRight} alt="" width={28} height={28} className="shrink-0 dark:invert" />
            </a>
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

/** 區塊標題（Figma：「公車即時動態」「我的動線」） */
export function SectionTitle({ children, aside, id, className, titleClassName }: { children: ReactNode; aside?: ReactNode; id?: string; className?: string; titleClassName?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 px-0.5", className)}>
      {/* 不經 cn（tailwind-merge）合併：它會把自訂字級 text-title3 當成和 text-[18px] 衝突而整個拿掉，連粗體一起掉 */}
      <h2 id={id} className={`text-title3 text-text-secondary ${titleClassName ?? ""}`}>{children}</h2>
      {aside}
    </div>
  );
}
