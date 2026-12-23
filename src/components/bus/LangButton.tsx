// 切換語言：按鈕寫的是「換過去的那一種」，看不懂目前語言的人也認得
import { getLang, setLang, tr } from "@/i18n";

export function LangButton() {
  const next = getLang() === "en" ? "zh" : "en";
  return (
    <button
      type="button"
      lang={tr("en", "zh-Hant-TW")}
      aria-label={tr("Switch to English", "切換為中文")}
      onClick={() => setLang(next)}
      className="glass-button cursor-pointer text-sm font-bold leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {tr("EN", "中")}
    </button>
  );
}
