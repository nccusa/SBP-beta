// Figma busInfoTags（1:871）：路線列下方的小膠囊標籤
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TagTone = "default" | "frequency" | "eta";

const TONE: Record<TagTone, string> = {
  // DayType／一般：灰底
  default: "bg-surface shadow-tag",
  // Figma busInfoTags（1:871）：Frequency（幾分鐘一班、幾台行駛中）灰綠 #B0DBC7 40%
  frequency: "bg-[#b0dbc766] shadow-tag-strong dark:bg-[#b0dbc72e]",
  // ETA（幾分後發車）：Figma 的青綠 #B7E9E9 50%
  eta: "bg-[#b7e9e980] shadow-tag-strong dark:bg-[#b7e9e92e]",
};

export function BusInfoTag({ tone = "default", children }: { tone?: TagTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap rounded-full border border-edge px-2 py-1 text-[10px] font-medium leading-3 tnum",
        "text-text-secondary",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

export function BusInfoTags({ children }: { children: ReactNode }) {
  return <span className="flex flex-wrap items-center gap-1.5">{children}</span>;
}
