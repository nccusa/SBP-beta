// Figma busTypeIndicator（1:1159）：從路線軸伸出的小圓點＋短線＋毛玻璃膠囊裡的公車圖示。
//   1 台：Normal（膠囊 30 寬、圖示 15）；2 台：Normal*2（兩顆相連的圓、圖示 12.5）；3 台以上：Morethan2（圖示＋「×N」）
// 膠囊底下永遠是同一個卡片底色，用算好的不透明色畫，看起來和毛玻璃一樣，不必每一格重算背景模糊。
// 即時資料沒有車種，輪椅車（Wheelchair）先不畫。
import busIcon from "@/assets/bus/bus-15.svg";
import busMore from "@/assets/bus/bus.svg"; // 和 Figma Morethan2 的 12.5px 圖示同一個檔
import pairShape from "@/assets/bus/bus-pair-shape.svg";
import pair1 from "@/assets/bus/bus-pair-1.svg";
import pair2 from "@/assets/bus/bus-pair-2.svg";

/** 三種標籤裡最寬的（3 台以上）：圓點 7.5＋短線 7.5＋膠囊 42.5。版面照這個寬度留位置，台數變了站名也不會移動 */
export const TAG_MAX_W = 57.5;
/** 停靠時標籤左緣離軸心多遠（從藍點裡伸出來） */
export const TAG_DOCK = 7;
/** 車的標示（公車標籤、台數）和站名之間至少留多少；所有把站名放在車右邊的版面都用這一個 */
export const TAG_GAP = 10;

export function BusTypeIndicator({ count = 1 }: { count?: number }) {
  return (
    <span aria-hidden="true" className="flex items-center">
      <span className="size-[7.5px] shrink-0 rounded-[25px] bg-[#ffffff8a] shadow-bus-dot dark:bg-white/40" />
      <span className="h-[1.25px] w-[7.5px] shrink-0 bg-[#ffffffcc] shadow-bus-dot dark:bg-white/50" />
      {count === 2 ? (
        <span className="relative h-5 w-[38.75px] shrink-0">
          {/* Figma 的 routeProgressShape：兩顆相連的毛玻璃圓（含陰影，所以圖比外框大） */}
          <span className="absolute left-0 top-[-0.04px] h-[20.037px] w-[39.107px]">
            <img src={pairShape} alt="" className="absolute inset-[-71.12%_-39.63%_-83.59%_-39.63%] block size-auto max-w-none dark:opacity-15" />
          </span>
          <img src={pair1} alt="" width={12.5} height={12.5} className="absolute left-[3.75px] top-[3.75px] dark:invert" />
          <img src={pair2} alt="" width={12.5} height={12.5} className="absolute left-[22.5px] top-[3.75px] dark:invert" />
        </span>
      ) : count > 2 ? (
        <span className="flex shrink-0 items-center justify-center rounded-[25px] bg-[#f5f5f5] px-1.5 py-[3.5px] shadow-bus-tag dark:bg-[#494949]">
          <img src={busMore} alt="" width={12.5} height={12.5} className="-me-0.5 dark:invert" />
          <span className="w-5 text-center font-mono text-xs font-medium leading-[1.5] text-text-primary tnum">×{count}</span>
        </span>
      ) : (
        <span className="flex w-[30px] shrink-0 items-center justify-center rounded-[25px] bg-[#f5f5f5] px-2 py-[2.5px] shadow-bus-tag dark:bg-[#494949]">
          <img src={busIcon} alt="" width={15} height={15} className="dark:invert" />
        </span>
      )}
    </span>
  );
}
