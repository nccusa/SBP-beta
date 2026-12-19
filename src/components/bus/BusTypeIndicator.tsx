// Figma busTypeIndicator（1:1159）：從路線軸伸出的小圓點＋短線＋公車圖示膠囊，多台車時加「×N」
import busIcon from "@/assets/bus/bus.svg";

export function BusTypeIndicator({ count = 1 }: { count?: number }) {
  return (
    <span aria-hidden="true" className="flex items-center">
      <span className="size-[7.5px] rounded-full bg-white/55 shadow-bus-dot dark:bg-white/40 backdrop-blur-[14px]" />
      <span className="h-[1.25px] w-[7.5px] bg-white/80 shadow-bus-dot dark:bg-white/50" />
      <span className="flex items-center rounded-full bg-white/30 px-1.5 dark:bg-white/12 py-[3.5px] shadow-bus-tag backdrop-blur-[14px]">
        <img src={busIcon} alt="" width={12.5} height={12.5} className="dark:invert" />
        {count > 1 && <span className="ms-0.5 text-xs font-medium leading-none text-text-primary tnum">×{count}</span>}
      </span>
    </span>
  );
}
