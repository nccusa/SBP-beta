// 校園公車：Figma「Open NCCU iOS」版。
// 畫面以網址 hash 切換，瀏覽器的上一頁與 iOS 的返回手勢都能用：
//   首頁（站點路線圖）→ #route-1／2／3（路線頁）→ #info（班表與規定）
//   舊網址：#routes、#stations 回首頁；#ride 到班表與規定的乘車規定；#route-2-WK 到 2 路
// 第一次打開先顯示介紹（Onboarding）。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fmt } from "./logic";
import { ROUTE_NOS, soonestRoute } from "./components/bus/model";
import { readStore, writeStore } from "./lib/storage";
import { NO_VEHICLES } from "./components/bus/vehicles";
import { TestPanel } from "./TestPanel";
import { useBuses, type Override } from "./useBuses";
import { BusRouteRealtime } from "./screens/BusRouteRealtime";
import { Onboarding } from "./screens/Onboarding";
import { hasSeenOnboarding, markOnboardingSeen, setGeoPref } from "./geo";
import { ScheduleInfo, type Mode } from "./screens/ScheduleInfo";
import { StationsOverview } from "./screens/StationsOverview";

const TEST_MODE = new URLSearchParams(location.search).has("test");
// 測試模式不擋介紹頁；?onboarding 強制顯示（截圖、討論用）
const SHOW_ONBOARDING = new URLSearchParams(location.search).has("onboarding") || (!TEST_MODE && !hasSeenOnboarding());
// ?test=10:15 直接以該測試時間開啟（加 &day=weekend 當作假日）（截圖、分享測試畫面用）；?test 不帶值則照舊從現在時間開始
const TEST_AT = /^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get("test") ?? "");
const INITIAL_OVERRIDE: Override = TEST_AT
  ? { on: true, mins: Number(TEST_AT[1]) * 60 + Number(TEST_AT[2]), weekend: new URLSearchParams(location.search).get("day") === "weekend" }
  : { on: false, mins: 720, weekend: false };

/** 寬螢幕右欄：這次瀏覽選過的路線 */
const ROUTE_KEY = "sbp.route";

/** 寬螢幕（≥ 1024px）：首頁變雙欄，路線頁改成首頁右欄 */
const WIDE = "(min-width: 1024px)";
function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

function useHash() {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  // 這次開啟頁面後有沒有在站內換過畫面；有的話「返回」用瀏覽器上一頁，否則直接回首頁
  const moved = useRef(false);
  useEffect(() => {
    const on = () => {
      moved.current = true;
      setHash(location.hash.slice(1));
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const back = () => {
    if (moved.current && history.length > 1) history.back();
    else location.hash = "";
  };
  return { hash, back };
}

export default function App() {
  const [override, setOverride] = useState<Override>(INITIAL_OVERRIDE);
  const { now, isWeekend, computed, live, vehicles, etas } = useBuses(override);
  const { hash, back } = useHash();
  const wide = useWide();
  const [infoMode, setInfoMode] = useState<Mode | null>(null);
  const [guide, setGuide] = useState(SHOW_ONBOARDING);
  const closeGuide = (geo?: "on" | "off") => {
    markOnboardingSeen();
    if (geo) setGeoPref(geo);
    setGuide(false);
    // 看完就把 ?onboarding 測試參數拿掉，重新整理不會再出現
    const u = new URL(location.href);
    if (u.searchParams.has("onboarding")) {
      u.searchParams.delete("onboarding");
      history.replaceState(history.state, "", u);
    }
  };

  const today: Mode = isWeekend ? "weekend" : "weekday";

  const routeNo = /^route-(\d+)/.exec(hash)?.[1];
  const validRoute = routeNo && ROUTE_NOS.includes(routeNo) ? routeNo : undefined;
  // 寬螢幕上路線頁就是首頁的右欄：網址仍是 #route-N（可分享、可上一頁），畫面不換
  const homeView = !guide && hash !== "info" && hash !== "ride" && (!validRoute || wide);
  // 寬螢幕右欄選了哪條：網址指定的優先，其次是這次瀏覽選過的，都沒有就是打開當下「最快來的那條」
  //（只在打開時決定一次，不會看到一半自己換掉）
  const [picked, setPicked] = useState(() => readStore("sessionStorage", ROUTE_KEY) ?? soonestRoute(computed, now));
  useEffect(() => {
    if (!wide || !validRoute) return;
    setPicked(validRoute);
    writeStore("sessionStorage", ROUTE_KEY, validRoute);
  }, [wide, validRoute]);
  const selected = validRoute ?? (ROUTE_NOS.includes(picked) ? picked : ROUTE_NOS[0]);

  // 換畫面時回到頂端；寬螢幕在首頁右欄切換路線不算換畫面
  const screenKey = homeView ? "home" : `${hash}|${guide}`;
  useLayoutEffect(() => {
    scrollTo(0, 0);
  }, [screenKey]);

  const testSlot = TEST_MODE || override.on ? (
    <div className="px-4 pt-4">
      {override.on && (
        <p className="pb-2 text-end text-sm text-text-secondary">
          測試時間 <span className="font-semibold text-text-primary tnum">{fmt(now)}</span>
        </p>
      )}
      {TEST_MODE && (
        <TestPanel override={override} now={now} isWeekend={isWeekend} onChange={setOverride} />
      )}
    </div>
  ) : null;

  let screen;
  if (guide) {
    screen = <Onboarding onDone={closeGuide} />;
  } else if (validRoute && !wide) {
    screen = (
      <BusRouteRealtime
        key={validRoute}
        no={validRoute}
        today={computed.find(({ r }) => r.no === validRoute)}
        now={now}
        isWeekend={isWeekend}
        vehicles={vehicles[validRoute] ?? NO_VEHICLES}
        etas={etas[validRoute]}
        testMins={override.on ? override.mins : undefined}
        liveStatus={live.status}
        onBack={back}
        testSlot={testSlot}
      />
    );
  } else if (hash === "info" || hash === "ride") {
    screen = (
      <ScheduleInfo
        mode={infoMode ?? today}
        today={today}
        onMode={setInfoMode}
        now={now}
        focus={hash === "ride" ? "rules" : undefined}
        onGuide={() => setGuide(true)}
        onBack={back}
        testSlot={testSlot}
      />
    );
  } else {
    screen = (
      <StationsOverview computed={computed} isWeekend={isWeekend} now={now} vehicles={vehicles} etas={etas} testMins={override.on ? override.mins : undefined} liveStatus={live.status} testSlot={testSlot} selected={wide ? selected : undefined} />
    );
  }

  // 自動適應：手機（360～430px）滿版，版面不變。
  //   平板直放（768～1023）：仍是單欄；首頁放寬到 720px，讓三張路線摘要能橫排
  //   寬螢幕（≥ 1024）：首頁雙欄最寬 1280px；班表與規定雙欄最寬 1100px；介紹頁與其他頁維持 560px 置中
  // 左右與上下都留 safe area（瀏海、圓角、橫放時的側邊）
  const width = guide
    ? "max-w-[560px]"
    : homeView
      ? "max-w-[560px] md:max-w-[720px] lg:max-w-[1280px]"
      : hash === "info" || hash === "ride"
        ? "max-w-[560px] lg:max-w-[1100px]"
        : "max-w-[560px]";
  return (
    <div className="min-h-dvh select-none">
      <div className={`mx-auto min-h-dvh w-full ${width} pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]`}>
        {screen}
      </div>
    </div>
  );
}
