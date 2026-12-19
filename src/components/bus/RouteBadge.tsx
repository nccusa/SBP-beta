// 路線圓牌：站點路線圖的欄首、路線列表、班表卡、路線頁都用同一顆，只差大小與狀態
import { cn } from "@/lib/utils";

export function RouteBadge({ no, live, off, size = "md", className }: { no: string; live?: boolean; off?: boolean; size?: "sm" | "md"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border border-edge font-bold text-text-primary shadow-tag tnum transition-colors duration-300",
        size === "md" ? "size-9 text-base" : "size-7 text-sm",
        live ? "bg-primary-pale" : "bg-surface",
        off && "text-text-tertiary",
        className,
      )}
    >
      {no}
    </span>
  );
}
