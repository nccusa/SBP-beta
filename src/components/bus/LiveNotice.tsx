// 抓不到即時位置時的說明。沒有這張卡，「抓不到」和「路上沒有車」看起來一模一樣。
import type { Live } from "@/live";
import { Card } from "@/components/ui";
import { tr } from "@/i18n";
import { cn } from "@/lib/utils";

export function LiveNotice({ status, className }: { status: Live["status"]; className?: string }) {
  return (
    <div role="status" className={cn("empty:hidden", className)}>
      {status === "error" && (
        <Card as="p" className="px-5 py-3 text-sm leading-[1.5] text-text-secondary">
          <span className="block">
            <span className="font-bold text-text-primary">{tr("暫時抓不到即時位置", "Live positions are unavailable")}</span>
            {tr("，請先看發車時間。", ". Please check the departure times for now.")}
          </span>
        </Card>
      )}
    </div>
  );
}
