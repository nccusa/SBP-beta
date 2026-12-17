// 到站外圈擴散：一片和停靠柔光（StopGlow）同樣的白→綠放射漸層，微模糊，從綠點往外擴大並淡出（參數見 tuning.ts）。
// 不用實線外框：Figma 的在站外圈是柔光，不是描邊。
// 用 WAAPI 直接在 DOM 上跑，播完就移除；不經過 React，每格的時間線也不會因此重畫。
import { TUNING, type Params } from "./tuning";

/**
 * 在 host（綠點的元素）裡放一圈，delay 毫秒後開始擴散。
 * once：擴散一次；double：兩圈先後；pulse：每隔 rippleGap 一圈，直到元素被移除。
 */
export function spread(host: HTMLElement, delay: number, size: number, P: Params = TUNING) {
  if (P.ripple === "none" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const count = P.ripple === "double" ? 2 : 1;
  const dur = P.rippleDur;
  const fromS = "translate(-50%, -50%) scale(1)";
  const toS = `translate(-50%, -50%) scale(${P.rippleScale})`;
  const ring = (i: number) => {
    const el = document.createElement("span");
    el.setAttribute("aria-hidden", "true");
    el.className = "pointer-events-none absolute left-1/2 top-1/2 block rounded-full";
    el.style.cssText = `width:${size}px;height:${size}px;background:radial-gradient(circle closest-side, #ffffff00 55%, var(--figma-primary-light));filter:blur(1px);opacity:0`;
    host.appendChild(el);
    const d = P.ripple === "pulse" ? Math.max(P.rippleGap, dur) : dur;
    const offset = P.ripple === "pulse" ? dur / d : 1;
    const anim = el.animate(
      [
        { transform: fromS, opacity: 0.45 },
        { transform: toS, opacity: 0, offset },
        { transform: toS, opacity: 0 },
      ],
      { duration: d, delay: delay + (i * dur * 0.35), iterations: P.ripple === "pulse" ? Infinity : 1, fill: "both" },
    );
    if (P.ripple !== "pulse") anim.onfinish = () => el.remove();
  };
  for (let i = 0; i < count; i++) ring(i);
}
