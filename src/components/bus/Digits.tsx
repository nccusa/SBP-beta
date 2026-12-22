// 會變的數字：只有變動的那一位從下面滾上來，其他字不動。
// 每一位的 key 帶內容（從右邊數，10 → 9 時個位對個位），換了字才會重新掛上，掛上時滾一次；
// 不量版面、不留舊字，沒變就什麼都不做。
import { Fragment, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "./motion";

const DUR = 260;

function Digit({ ch, liveRef }: { ch: string; liveRef: RefObject<boolean> }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    // 第一次出現、或在藏起來的頁面裡，都不滾
    if (!el || !liveRef.current || el.closest("[hidden]") || prefersReducedMotion()) return;
    el.animate({ opacity: [0, 1], transform: ["translateY(0.5em)", "none"] }, { duration: DUR, easing: "cubic-bezier(.32,.72,0,1)" });
  }, [liveRef]);
  return (
    <span ref={ref} className="inline-block">
      {ch}
    </span>
  );
}

export function Digits({ children }: { children: string }) {
  const liveRef = useRef(false);
  useEffect(() => {
    liveRef.current = true;
  }, []);
  const n = children.length;
  return [...children].map((ch, i) => (/\d/.test(ch) ? <Digit key={`${n - i}-${ch}`} ch={ch} liveRef={liveRef} /> : <Fragment key={`${n - i}-${ch}`}>{ch}</Fragment>));
}
