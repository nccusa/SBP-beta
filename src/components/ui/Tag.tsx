// 小標籤：只顯示資訊，不能點。Figma busInfoTags（1:871）與班表的時刻。
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TagTone = "default" | "frequency" | "eta";

const TONE: Record<TagTone, string> = {
  // DayType／一般：灰底
  default: "bg-surface shadow-tag",
  // Figma busInfoTags（1:871）的 Frequency（幾分鐘一班、幾台行駛中）：很淡的藍
  frequency: "bg-tag-frequency shadow-tag-strong",
  // ETA（幾分後發車）：同一個藍，濃一點
  eta: "bg-tag-eta shadow-tag-strong",
};

export function Tag({ tone = "default", small, children }: { tone?: TagTone; /** 夾在一行字中間的小號（折返） */ small?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full border border-edge text-[10px] font-medium tnum",
        small ? "px-1.5 py-0.5 leading-none text-text-secondary" : "px-2 py-1 leading-3 text-text-primary",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

/** 一排標籤，放不下就折行 */
export function TagRow({ children }: { children: ReactNode }) {
  return <span className="flex flex-wrap items-center gap-1.5">{children}</span>;
}

/** 班表上的一個時刻：已過（刪除線）、下一班（藍底）、之後 */
export function TimeChip({ state, children }: { state: "past" | "next" | "later"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "min-w-11 rounded-full px-2 py-1 text-center text-sm tnum",
        state === "past" && "text-text-tertiary line-through decoration-text-tertiary/60",
        state === "later" && "bg-surface text-text-primary shadow-tag",
        state === "next" && "bg-primary font-bold text-on-primary shadow-tag-strong",
      )}
    >
      {children}
    </span>
  );
}
