// 切換語言：按鈕寫的是「換過去的那一種」，看不懂目前語言的人也認得。
// 按下去按鈕上的字立刻換，畫面上的字再跟著換（transitions.ts 的 switchLang）；換到一半再按就換回來
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { IconButton } from "@/components/ui";
import { getLang, setLang, type Lang } from "@/i18n";
import { rollIn, switchLang } from "./transitions";

export function LangButton() {
  /** 已經按了、畫面還沒換過去的語言 */
  const [to, setTo] = useState<Lang | null>(null);
  const face = useRef<HTMLSpanElement>(null);
  const en = (to ?? getLang()) === "en";
  const press = () => {
    const next = en ? "zh" : "en";
    flushSync(() => setTo(next));
    if (face.current) rollIn(face.current);
    switchLang(
      next === getLang()
        ? null
        : () => {
            setLang(next);
            setTo(null);
          },
    );
  };
  return (
    <IconButton lang={en ? "zh-Hant-TW" : "en"} label={en ? "切換為中文" : "Switch to English"} onClick={press}>
      <span ref={face} data-lang-face className="inline-block">
        {en ? "中" : "EN"}
      </span>
    </IconButton>
  );
}
