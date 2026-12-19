// Figma busInfoTags（1:871）：路線列下方的小膠囊標籤
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TagTone = "default" | "frequency" | "eta";

const TONE: Record<TagTone, string> = {
  // DayType／一般：灰底
  default: "bg-surface shadow-tag",
  // Frequency（幾台行駛中、尖峰離峰）：資訊，不是狀態，用一般灰底
  frequency: "bg-surface shadow-tag-strong",
  // ETA（幾分後發車）：綠 3 提示底色
  eta: "bg-primary-pale shadow-tag-strong",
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
