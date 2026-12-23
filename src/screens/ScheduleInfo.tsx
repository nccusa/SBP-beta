// 班表與規定（#info，舊網址 #ride 也到這裡）：規劃行程、第一次搭車時看的一頁。
//   平日／假日切換 → 各路線班表卡（同路線頁那張，多列停靠站、標題連回路線頁）
//   → 所有路線共通的乘車規定 → 定位與隱私 → 資料來源
// 以前「班次資訊」「乘車資訊」分成兩頁、路線列表又各連一次，現在合成一頁。
import { useEffect, useState, type ReactNode } from "react";
import { LocateFixed } from "lucide-react";
import { BusNavigationHeader } from "@/components/bus/BusNavigationHeader";
import { BusRouteInfo } from "@/components/bus/BusRouteInfo";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { LangButton } from "@/components/bus/LangButton";
import { Phr } from "@/components/bus/Phr";
import { switchDay } from "@/components/bus/transitions";
import { RideRules, Sources } from "@/components/bus/RideRules";
import { HOLI, INFO, INFO_WK, MODE_NOTE, WEEKDAYS } from "@/data";
import { dataText, listSep, stopName, tr } from "@/i18n";
import { GA_ID } from "@/analytics";
import { DOWN_STOPS, MARK_METERS, getGeoPref, locateOnce, setGeoPref, type GeoPref } from "@/geo";

export type Mode = "weekday" | "weekend";

type Props = {
  mode: Mode;
  today: Mode;
  onMode: (m: Mode) => void;
  now: number;
  /** 從舊網址 #ride 進來時直接捲到乘車規定 */
  focus?: "rules";
  onGuide: () => void;
  /** 手機的返回鈕；寬螢幕由左側側邊欄換頁，不給 */
  onBack?: () => void;
  testSlot?: ReactNode;
};

export function ScheduleInfo({ mode, today, onMode, now, focus, onGuide, onBack, testSlot }: Props) {
  const [tab, setTab] = useState<Mode>(); // 選取塊先走，內容退場後才換
  const pick = (m: Mode) => {
    setTab(m);
    switchDay(() => {
      setTab(undefined);
      onMode(m);
    });
  };
  const list = mode === "weekend" ? INFO_WK : INFO;
  useEffect(() => {
    if (focus) document.getElementById(`${focus}-title`)?.scrollIntoView();
  }, [focus]);

  return (
    <>
      <div className="lg:hidden">
        <BusNavigationHeader title={tr("班表與規定", "Timetable & rules")} onBack={onBack} action={<LangButton />} />
      </div>
      <h1 className="hidden px-4 pt-6 text-[22px] font-bold leading-tight text-text-primary lg:block">{tr("班表與規定", "Timetable & rules")}</h1>
      {testSlot}
      <main className="flex select-text flex-col gap-5 px-4 pb-4 pt-3">
        {/* 寬螢幕：切換器不拉滿整頁寬 */}
        <div className="lg:w-[360px]">
        <DirectionSegmentedControl
          label={tr("班表", "Timetable")}
          value={tab ?? mode}
          onChange={pick}
          options={[
            { value: "weekday", label: tr("平日", "Weekday") },
            { value: "weekend", label: tr("假日", "Weekend") },
          ]}
        />
        </div>
        {/* 行駛日說明也放在卡片裡：這一頁除了頁面標題，不放卡片外的文字 */}
        <p data-day="" className="numo-card px-5 py-4 text-sm leading-[1.5] text-text-secondary">
          <span className="block font-bold text-text-primary">{mode === "weekend" ? tr("假日行駛日", "Weekend & holiday service") : tr("平日行駛日", "Weekday service")}</span>
          {dataText(mode === "weekend" ? HOLI : WEEKDAYS)}
          {MODE_NOTE[mode] && (
            <>
              {tr("。", ". ")}
              <Phr text={dataText(MODE_NOTE[mode])} />
            </>
          )}
        </p>
        {/* 寬螢幕：班表卡、乘車規定、定位、資料來源排成兩欄瀑布流（由上往下接著排），卡片之間不留大空洞 */}
        <div className="flex flex-col gap-5 lg:block lg:columns-2 lg:gap-5">
          {list.map((r) => (
            <div key={r.id} data-day="" className="lg:mb-5 lg:break-inside-avoid">
              <BusRouteInfo r={r} now={now} live={mode === today} overview />
            </div>
          ))}
          <div className="lg:mb-5 lg:break-inside-avoid">
            <RideRules titleId="rules-title" />
          </div>
          <div className="lg:mb-5 lg:break-inside-avoid">
            <GeoCard onGuide={onGuide} />
          </div>
          {/* 資料來源也排進瀑布流，不另外橫跨兩欄（否則會黏在較長那欄底下） */}
          <div className="lg:mb-5 lg:break-inside-avoid">
            <Sources />
          </div>
        </div>
      </main>
    </>
  );
}

function GeoCard({ onGuide }: { onGuide: () => void }) {
  const [pref, setPref] = useState<GeoPref>(getGeoPref);
  const on = pref === "on";
  const toggle = () => {
    const next = on ? "off" : "on";
    setGeoPref(next);
    setPref(next);
    // 開啟時順便查一次，讓瀏覽器在按下的當下跳出權限詢問
    if (next === "on") void locateOnce();
  };
  return (
    <section aria-labelledby="geo-title" className="numo-card grid gap-3 px-5 py-5 text-sm leading-[1.6] text-text-secondary">
      <h2 id="geo-title" className="text-title3 text-text-primary">{tr("定位與隱私", "Location & privacy")}</h2>
      <p>
        <Phr text={tr(
          `打開或回到首頁時查一次你的位置：離你 ${MARK_METERS} 公尺內最近的站，會在路線圖上標出來；打開時如果在${DOWN_STOPS.join("、")}附近就顯示返程，其他地方顯示去程。位置只在這支手機上比對，不會上傳或儲存。`,
          `Your location is checked once each time you open or return to the home page. The nearest stop within ${MARK_METERS} m is marked on the map. If you open the page near ${DOWN_STOPS.map(stopName).join(listSep())}, it shows downhill buses; anywhere else, uphill. Your location is only compared on this device and is never uploaded or stored.`,
        )} />
      </p>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-medium text-text-primary">
          <LocateFixed className={on ? "size-4 text-accent-text" : "size-4 text-text-tertiary"} aria-hidden="true" />
          {on ? tr("已開啟", "On") : tr("未開啟", "Off")}
        </span>
        <button
          type="button"
          onClick={toggle}
          className="cursor-pointer rounded-full border border-edge bg-surface px-4 py-1.5 text-sm font-bold text-text-primary shadow-tag outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {on ? tr("關閉定位", "Turn off") : tr("開啟定位", "Turn on")}
        </button>
      </div>
      {on && <p className="text-xs">{tr("如果之前在瀏覽器按過「不允許」，要到瀏覽器的網站設定裡開啟位置權限。", "If you blocked location before, allow it again in your browser’s site settings.")}</p>}
      {GA_ID && (
        <p>
          <Phr text={tr(
            "本站用 Google Analytics 統計瀏覽量：會使用 Cookie，並記錄看了哪些畫面、捲動與點連結等操作、裝置類型與大概的地區；不含你的定位座標，也不用於廣告。",
            "This site uses Google Analytics to count visits. It uses cookies and records the pages you view, actions such as scrolling and link clicks, your device type and approximate region. It never includes your coordinates and is not used for ads.",
          )} />
        </p>
      )}
      <button type="button" onClick={onGuide} className="w-fit cursor-pointer text-sm font-medium text-text-primary underline underline-offset-4">
        {tr("重新看使用說明", "Show the guide again")}
      </button>
    </section>
  );
}
