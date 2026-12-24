// 切換語言：按鈕寫的是「換過去的那一種」，看不懂目前語言的人也認得
import { IconButton } from "@/components/ui";
import { getLang, setLang, tr } from "@/i18n";

export function LangButton() {
  const next = getLang() === "en" ? "zh" : "en";
  return (
    <IconButton lang={tr("en", "zh-Hant-TW")} label={tr("Switch to English", "切換為中文")} onClick={() => setLang(next)}>
      {tr("EN", "中")}
    </IconButton>
  );
}
