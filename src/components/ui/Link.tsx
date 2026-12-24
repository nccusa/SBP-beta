// 連結：全站只有這裡畫 <a>。
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { tr } from "@/i18n";
import { FOCUS } from "./focus";

/** 整塊可以點的區域（路線列、路線卡、圓牌、側邊欄）：只給焦點框，外觀由放進去的內容決定 */
export function LinkArea({ className = "", ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...rest} className={`${className} ${FOCUS}`} />;
}

/** 內文裡連到其他網站的連結：底線、另開新視窗，並告訴旁白 */
export function ExternalLink({ href, className = "", children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={`text-link ${className} ${FOCUS}`}>
      {children}
      <span className="sr-only">{tr("（另開新視窗）", " (opens in a new window)")}</span>
    </a>
  );
}
