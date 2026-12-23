// 換頁時停住滑動的慣性。
//
// 觸控板（和手機）手指離開後，頁面還會再滑一小段。這時點進另一頁，剩下的慣性會繼續捲新的那一頁，
// 看起來就像一打開就跳到班表。做法：換頁當下如果還在滑，先鎖住捲動，等慣性結束就放開。
/** 最後一次捲動後這麼久（ms）沒有動靜，就當作慣性結束 */
const QUIET = 120;
/** 換頁前這麼久（ms）以內捲過，就可能還有慣性。比 QUIET 長，因為按下到換頁之間畫面可能正忙 */
const RECENT = 250;
/** 最多鎖這麼久（ms） */
const MAX = 3000;

let last = -Infinity;
let release: (() => void) | null = null;
const mark = () => {
  last = performance.now();
};

/** 開始留意捲動；回傳停止的函式 */
export function watchScroll() {
  addEventListener("wheel", mark, { passive: true });
  addEventListener("scroll", mark, { passive: true });
  return () => {
    removeEventListener("wheel", mark);
    removeEventListener("scroll", mark);
    release?.();
  };
}

/**
 * 換頁前呼叫：還在滑就鎖住。使用者按下、觸碰、按鍵，或再滑一次（力道突然變大）時立刻放開。
 * y：新的那一頁應該停在哪裡；鎖住前已經送出的那一格會偷跑，要拉回來。不給就不管
 */
export function stopMomentum(y?: number) {
  release?.(); // 鎖住期間又換一頁：改用新的位置重新鎖
  if (performance.now() - last > RECENT) return;
  const s = document.documentElement.style;
  s.overflowY = "hidden";
  // 捲軸佔位置的系統：鎖住時留著捲軸的寬度，版面不會左右跳
  s.scrollbarGutter = innerWidth > document.documentElement.clientWidth ? "stable" : "";
  const start = performance.now();
  let id = 0;
  let raf = 0;
  const free = () => release?.();
  let least = Infinity;
  const hold = () => {
    if (y !== undefined && Math.abs(scrollY - y) > 1) scrollTo(0, y);
  };
  // 畫面忙的時候，計時器會比排隊中的滾輪事件先到：多等兩格，確定真的沒有動靜才放開
  const settle = () => {
    raf = requestAnimationFrame(() => (raf = requestAnimationFrame(free)));
  };
  const wheel = (e?: WheelEvent) => {
    clearTimeout(id);
    cancelAnimationFrame(raf);
    if (e) {
      // 慣性只會越來越小
      const d = Math.abs(e.deltaY);
      if (d > least * 2 + 10) return free();
      least = Math.min(least, d);
    }
    id = window.setTimeout(settle, Math.min(QUIET, Math.max(0, start + MAX - performance.now())));
  };
  const inputs = ["pointerdown", "touchstart", "keydown"] as const;
  release = () => {
    release = null;
    clearTimeout(id);
    cancelAnimationFrame(raf);
    s.overflowY = s.scrollbarGutter = "";
    removeEventListener("wheel", wheel);
    removeEventListener("scroll", hold);
    inputs.forEach((e) => removeEventListener(e, free));
  };
  addEventListener("wheel", wheel, { passive: true });
  addEventListener("scroll", hold, { passive: true });
  inputs.forEach((e) => addEventListener(e, free, { passive: true }));
  wheel();
}
