// 頁首：照 Open NCCU Web 的 Head（Openmeet 結果頁）——左邊 40px 返回鈕、標題靠左緊接在後、右邊放動作按鈕。
// （原本照 iOS busNavigationHeader 1:1558 是 52px 玻璃鈕＋置中標題；網頁版改用 Web 的版本）
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { tr } from "@/i18n";

type Props = {
  title: string;
  /** 有值才顯示返回鈕 */
  onBack?: () => void;
  /** 右側按鈕（例如資訊） */
  action?: ReactNode;
  /** 標題下方一行灰色小字（Web 的 EventInfo）：例如行駛日、時間、起訖站 */
  meta?: ReactNode;
};

export function BusNavigationHeader({ title, onBack, action, meta }: Props) {
  return (
    <header className="flex flex-col gap-3 px-4 pt-4">
      {/* 沒有按鈕的頁面（首頁）也保留 40px 高，標題位置和有按鈕的頁一致 */}
      <div className="flex min-h-10 items-center gap-3">
        {onBack && (
          <button type="button" onClick={onBack} className="glass-button cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={tr("返回", "Back")}>
            <ChevronLeft className="size-5" strokeWidth={2.25} aria-hidden="true" />
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold leading-[1.5] tracking-[0.02em] text-neutral-01">{title}</h1>
        {action && <div className="flex shrink-0 gap-2">{action}</div>}
      </div>
      {meta && <p className="text-xs font-medium leading-[1.5] tracking-[0.02em] text-text-secondary">{meta}</p>}
    </header>
  );
}

export function GlassIconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="glass-button cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={label}>
      {children}
    </button>
  );
}
