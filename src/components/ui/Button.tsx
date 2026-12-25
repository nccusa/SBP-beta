// 按鈕：全站只有這裡畫 <button>。材質照 Figma Open NCCU Web 的「Button Base」（5939:23748），識別色換成藍。
//   size="cta"  一個畫面最主要的動作（下一步、允許定位、先不要），48px 高、佔滿整行、內緣較厚
//   size="md"   其他動作（略過、開啟定位），40px 高，和圓形圖示按鈕同高、同材質
//   tone="primary" 藍底；tone="secondary" 和頁面同底色。都沒有框線，立體感只靠內緣亮暗
// 顏色、陰影、高度在 styles.css 的 btn-*，改那裡就會全站一起變。
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FOCUS } from "./focus";

const BASE = `cursor-pointer select-none ${FOCUS}`;

type ButtonProps = {
  onClick: () => void;
  children: ReactNode;
  tone?: "primary" | "secondary";
  size?: "cta" | "md";
  /** 文字前面的圖示 */
  icon?: ReactNode;
};

const LOOK = {
  cta: { primary: "btn-cta btn-cta-primary", secondary: "btn-cta btn-cta-secondary" },
  md: { primary: "btn-md btn-primary", secondary: "btn-md btn-secondary" },
};

export function Button({ onClick, children, tone = "secondary", size = "md", icon }: ButtonProps) {
  return (
    <button type="button" onClick={onClick} className={cn(LOOK[size][tone], BASE)}>
      {icon}
      {/* 字自己一個元素：換語言時只有字淡出淡入，按鈕留在原地 */}
      <span>{children}</span>
    </button>
  );
}

/** 圓形按鈕：放一個圖示或一兩個字（返回、資訊、切換語言） */
export function IconButton({ label, onClick, lang, children }: { label: string; onClick: () => void; lang?: string; children: ReactNode }) {
  return (
    <button type="button" lang={lang} aria-label={label} onClick={onClick} className={cn("btn-icon btn-secondary text-sm leading-none", BASE)}>
      {children}
    </button>
  );
}

/** 看起來像連結的按鈕：在段落裡、不換網址的小動作（重新看使用說明） */
export function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("text-link w-fit text-sm", BASE)}>
      {children}
    </button>
  );
}
