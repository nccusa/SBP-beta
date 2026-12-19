// 深色模式：跟隨系統設定，外層 data-theme="dark|light" 優先。顏色見 styles.css 的 .dark（照 Figma 深色底稿）。
import { useSyncExternalStore } from "react";

export function followTheme() {
  const root = document.documentElement;
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const forced = root.dataset.theme;
    const dark = forced ? forced === "dark" : mq.matches;
    root.classList.toggle("dark", dark);
    // 網址列、狀態列的底色跟著換
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#232323" : "#F0F0F0");
  };
  apply();
  mq.addEventListener("change", apply);
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
}

const subscribe = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => o.disconnect();
};
/** 目前是不是深色（SVG 濾鏡這類 CSS 換不到的地方用） */
export function useDark() {
  return useSyncExternalStore(subscribe, () => document.documentElement.classList.contains("dark"), () => false);
}
