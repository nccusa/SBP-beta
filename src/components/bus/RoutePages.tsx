// 幾張頁面（三條路線、或去程／返程）用上方切換器換頁。沒有左右滑動、沒有換頁動畫：按下去就直接換成那一頁。
// 每一頁一直都在（沒選中的用 hidden 藏起來），所以換頁不會重建、車的動畫狀態不會重來。
import type { ReactNode } from "react";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { tr } from "@/i18n";
import { cn } from "@/lib/utils";

export type Slide = { value: string; label: string; busy: boolean; node: ReactNode };

/**
 * busyText：旁白與小藍點的說法（路線是「這條路線有車」，方向是「這個方向有車」）
 * instant：value 是程式換的（例如打開時依資料決定方向）：切換器的選取塊直接到位
 * dur：切換器選取塊滑動的時間，和內容切換一致
 * flush：不要外側的左右內距（路線頁、首頁的卡片本身已經在頁面內距裡）
 * hideControl：切換器由外面畫（例如首頁的去程、返程），這裡只負責顯示選中的那一頁
 */
export function RoutePages({
  slides,
  value,
  onChange,
  between,
  busyText = tr("這條路線有車", "buses running on this route"),
  instant,
  flush,
  hideControl,
  dur,
}: {
  slides: Slide[];
  value: string;
  onChange: (v: string) => void;
  between?: ReactNode;
  busyText?: string;
  instant?: boolean;
  flush?: boolean;
  hideControl?: boolean;
  dur?: number;
}) {
  return (
    <>
      {!hideControl && (
        <div className={flush ? undefined : "px-4"}>
          <DirectionSegmentedControl
            label={tr("路線", "Route")}
            value={value}
            onChange={onChange}
            options={slides}
            busy={Object.fromEntries(slides.map((s) => [s.value, s.busy]))}
            busyText={busyText}
            instant={instant}
            dur={dur}
          />
        </div>
      )}
      {between}
      {slides.map((s) => (
        <div key={s.value} role="group" aria-label={s.label} hidden={s.value !== value} className={cn(!flush && "px-2.5")}>
          {s.node}
        </div>
      ))}
    </>
  );
}
