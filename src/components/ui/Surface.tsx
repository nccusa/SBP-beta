// 面：卡片（浮起）、內凹框、分隔線，和卡片裡的標題、可收合的列。
import { ChevronDown } from "lucide-react";
import type { AnchorHTMLAttributes, CSSProperties, HTMLAttributes, MouseEvent, ReactNode } from "react";
import { FOCUS } from "./focus";
import { LinkArea } from "./Link";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "p" | "ul";
  /** 內距：md 是一般內容卡；不給就由內容自己決定（路線圖、清單） */
  pad?: "md" | "sm";
};

const PAD = { md: "px-5 py-5", sm: "px-5 py-4" };

/** 卡片。底色、圓角、陰影在 styles.css 的 numo-card */
export function Card({ as: Tag = "div", pad, className = "", ...rest }: CardProps) {
  return <Tag {...rest} className={`numo-card ${pad ? PAD[pad] : ""} ${className}`} />;
}

/** 整張都可以點的卡片（平板的路線摘要）：滑鼠移上去時浮高一點 */
export function CardLink({ className = "", ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <LinkArea {...rest} className={`numo-card transition-shadow hover:shadow-[var(--sh-card),0_6px_22px_-4px_#00000033] ${className}`} />;
}

/** 卡片裡的標題 */
export function CardTitle({ as: Tag = "h2", id, className = "", children }: { as?: "h2" | "h3" | "span"; id?: string; className?: string; children: ReactNode }) {
  // 不經 cn（tailwind-merge）合併：它會把自訂字級 text-title3 當成文字顏色拿掉
  return (
    <Tag id={id} className={`text-title3 text-text-primary ${className}`}>
      {children}
    </Tag>
  );
}

/** 內凹的框：放一個要特別看到的東西（下一班、介紹頁的定位圖示） */
export function Well({ round, className = "", children }: { round?: boolean; className?: string; children: ReactNode }) {
  return <div className={`${round ? "rounded-full" : "smooth-card"} bg-surface shadow-crater ${className}`}>{children}</div>;
}

/** 新擬態分隔線；清單裡用 as="li" */
export function Divider({ as: Tag = "div", className = "", style }: { as?: "div" | "li" | "span"; className?: string; style?: CSSProperties }) {
  return <Tag aria-hidden="true" style={style} className={`numo-divider ${className}`} />;
}

/** 收合列：文字和上下內容靠左對齊，箭頭跟在文字後面，朝下＝可展開、朝上＝可收起。外層的 details 要有 group */
export function FoldSummary({ onClick, className = "", children }: { onClick: (e: MouseEvent<HTMLElement>) => void; className?: string; children: ReactNode }) {
  return (
    <summary
      onClick={onClick}
      className={`flex w-fit cursor-pointer list-none items-center gap-1 rounded-lg py-2 text-xs font-medium text-text-secondary [&::-webkit-details-marker]:hidden ${className} ${FOCUS}`}
    >
      <span>{children}</span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform duration-(--move) ease-(--glide) group-[[open]:not([data-shut])]:rotate-180 motion-reduce:transition-none" />
    </summary>
  );
}
