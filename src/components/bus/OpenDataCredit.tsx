import { ExternalLink } from "@/components/ui";
import { OPEN_DATA_LICENSE, openDataCredit } from "@/data";

/** 臺北市開放資料的來源標示（授權條款規定的格式），放在「資料來源」卡最後一項 */
export function OpenDataCredit() {
  // 跟著頁面語言：雙語版切換時會改 <html lang>
  const en = document.documentElement.lang === "en";
  return (
    <li>
      {openDataCredit(new Date().getFullYear(), en)}
      {en ? " Open Government Data License: " : "政府資料開放授權條款："}
      <ExternalLink className="break-all" href={OPEN_DATA_LICENSE}>
        {OPEN_DATA_LICENSE}
      </ExternalLink>
    </li>
  );
}
