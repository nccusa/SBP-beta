// 去程、返程兩張圖並排，換方向時整組滑動：去程在左、返程在右，和上方切換器的位置、時間、曲線一致。
// 兩張圖一直都在（只是另一張看不到），所以換方向不會重建、車不會重新出現，滑到一半再按也能直接折返。
import type { ReactNode } from "react";
import type { Dir } from "@/data";
import { SLIDE, SLIDE_EASE } from "./motion";

type Page = { height: number; node: ReactNode };

/** instant：不是使用者換的（打開時依資料決定方向），直接到位不滑動 */
export function DirectionPager({ dir, up, down, instant }: { dir: Dir; up: Page; down?: Page; instant?: boolean }) {
  const ms = instant ? 0 : SLIDE;
  const shown = dir === "down" && down ? down : up;
  const move = { transitionDuration: `${ms}ms`, transitionTimingFunction: SLIDE_EASE };
  return (
    <div className="overflow-clip rounded-[inherit] transition-[height] motion-reduce:transition-none" style={{ height: shown.height, ...move }}>
      <div className="flex items-start transition-transform motion-reduce:transition-none" style={{ transform: `translateX(${shown === up ? 0 : -100}%)`, ...move }}>
        {[up, down].map((p, i) => {
          if (!p) return null;
          const on = p === shown;
          return (
            <div
              key={i}
              inert={!on}
              aria-hidden={!on}
              className="w-full shrink-0 transition-[visibility] motion-reduce:transition-none"
              // 滑完才藏起來；藏起來之後脈動不再重畫
              style={{ visibility: on ? "visible" : "hidden", transitionDuration: "0s", transitionDelay: on ? "0s" : `${ms}ms` }}
            >
              {p.node}
            </div>
          );
        })}
      </div>
    </div>
  );
}
