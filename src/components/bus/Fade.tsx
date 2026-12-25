// 依資料出現、消失的小東西（例如「2 台行駛中」）：淡入淡出，不突然冒出來或不見。
// 消失時保留最後的內容，淡完才拿掉。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FADE } from "./motion";

export function Fade({ children }: { children: ReactNode }) {
  const on = !!children;
  const last = useRef(children);
  if (on) last.current = children;
  const [kept, setKept] = useState(on);
  useEffect(() => {
    if (on) return setKept(true);
    const t = setTimeout(() => setKept(false), FADE);
    return () => clearTimeout(t);
  }, [on]);
  if (!on && !kept) return null;
  return (
    <span aria-hidden={!on || undefined} className={cn("inline-flex transition-opacity ease-out starting:opacity-0 motion-reduce:transition-none", !on && "opacity-0")} style={{ transitionDuration: `${FADE}ms` }}>
      {last.current}
    </span>
  );
}
