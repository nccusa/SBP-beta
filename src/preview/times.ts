// 測試頁拉桿選的時間：要在 App 之前載入，App 讀到的 TIME 才會是改過的（phone.tsx 的第二個 import）。
import { TIME } from "@/components/bus/time";

const own = window.frameElement as HTMLElement | null;
const picked = (own?.dataset.times ?? "").split(",").map(Number);
if (picked.length === 4 && picked.every((n) => n > 0)) {
  [TIME.tap, TIME.fade, TIME.move, TIME.page] = picked;
  const s = document.documentElement.style;
  s.setProperty("--fade", `${TIME.fade}ms`);
  s.setProperty("--move", `${TIME.move}ms`);
}
