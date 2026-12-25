// 校園公車：Figma「Open NCCU iOS」版。
// 畫面以網址 hash 切換，瀏覽器的上一頁與 iOS 的返回手勢都能用：
//   首頁（站點路線圖）→ #route-1／2／3（路線頁）→ #info（班表與規定）
//   舊網址：#routes、#stations 回首頁；#ride 到班表與規定的乘車規定；#route-2-WK 到 2 路
// 第一次打開先顯示介紹（Onboarding）。
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { trackPage } from "./analytics";
import { useLang } from "./i18n";
import { dayParam, fmt } from "./logic";
import { ROUTE_NOS } from "./components/bus/model";
import { watchScroll } from "./momentum";
import { navigate } from "./components/bus/stage";
import { PRESSABLE, pressDown, pressUp } from "./components/bus/transitions";
import { SideRail, type RailPage } from "./components/bus/SideRail";
import { NO_VEHICLES } from "./components/bus/vehicles";
import { TestPanel } from "./TestPanel";
import { useBuses, type Override } from "./useBuses";
import { BusRouteRealtime } from "./screens/BusRouteRealtime";
import { Onboarding } from "./screens/Onboarding";
import { hasSeenOnboarding, markOnboardingSeen, setGeoPref } from "./geo";
import { ScheduleInfo, type View as Timetable } from "./screens/ScheduleInfo";
import { StationsOverview } from "./screens/StationsOverview";

const TEST_MODE = new URLSearchParams(location.search).has("test");
// 測試模式不擋介紹頁；?onboarding 強制顯示（截圖、討論用）
const SHOW_ONBOARDING = new URLSearchParams(location.search).has("onboarding") || (!TEST_MODE && !hasSeenOnboarding());
// ?test=10:15 直接以該測試時間開啟（加 &day= 指定日別：weekend 假日、winter 寒假平日、winter-weekend 寒假假日、suspended 春節停駛）（截圖、分享測試畫面用）；?test 不帶值則照舊從現在時間開始
const TEST_AT = /^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get("test") ?? "");
const INITIAL_OVERRIDE: Override = TEST_AT
  ? { on: true, mins: Number(TEST_AT[1]) * 60 + Number(TEST_AT[2]), day: dayParam(new URLSearchParams(location.search).get("day")) }
  : { on: false, mins: 720, day: "weekday" };

/** 寬螢幕（≥ 1024px，或摺疊手機展開橫放；和 styles.css 的 lg 一致）：左邊固定收合側邊欄（寬版排版 A2），各頁改成寬版 */
const WIDE = "(min-width: 1024px), (min-width: 900px) and (min-height: 480px)";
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

/** 看得到的畫面：網址決定哪一頁，使用說明蓋在最上面 */
type View = { hash: string; guide: boolean };
/** 目前那一頁的名字；guide 是使用說明 */
type Page = RailPage | "guide";
function pageOf({ hash, guide }: View): Page {
  if (guide) return "guide";
  const no = /^route-(\d+)/.exec(hash)?.[1];
  return no && ROUTE_NOS.includes(no) ? `route-${no}` : hash === "info" || hash === "ride" ? "info" : "home";
}

function usePages() {
  // gone：已經離開、換頁動畫還沒走完的頁（stage.ts）
  const [view, setView] = useState<View & { gone: Page[] }>(() => ({ hash: location.hash.slice(1), guide: SHOW_ONBOARDING, gone: [] }));
  // 在站內走到第幾步，記在瀏覽器的上一頁紀錄裡（history.state）：
  // 知道這次是往前還是往回，換頁的方向才對；0 是一打開的那一頁，前面沒有站內的頁可以回
  const at = useRef<number>(history.state?.at ?? 0);
  const shown = useRef<View>(view);
  const ys = useRef(new Map<string, number>());
  // iOS 側滑返回時瀏覽器自己已經演過一次換頁，不再疊一次
  const swiped = useRef(false);
  const go = useCallback((next: View, back: boolean) => {
    const from = pageOf(shown.current);
    const to = pageOf(next);
    shown.current = next;
    const change = (gone: string[]) => setView({ ...next, gone: gone as Page[] });
    if (from === to) change([]);
    else navigate({ from, to, back: back || to === "home", ys: ys.current, change, wide: matchMedia(WIDE).matches, plain: swiped.current, free: next.hash === "ride" });
    swiped.current = false;
  }, []);
  const sync = useCallback(() => {
    const hash = location.hash.slice(1);
    if (hash === shown.current.hash) return;
    // 按連結來的還沒有記號，是新的一步
    const to: number = history.state?.at ?? at.current + 1;
    const back = to < at.current;
    at.current = to;
    history.replaceState({ at: to }, "");
    go({ ...shown.current, hash }, back);
  }, [go]);
  useEffect(() => {
    // 捲動位置自己管：瀏覽器會在換畫面之前就先捲，舊畫面會跳一下
    history.scrollRestoration = "manual";
    history.replaceState({ at: at.current }, "");
    const unwatch = watchScroll();
    const pop = (e: PopStateEvent) => {
      swiped.current = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition;
    };
    addEventListener("popstate", pop);
    addEventListener("hashchange", sync);
    return () => {
      unwatch();
      removeEventListener("popstate", pop);
      removeEventListener("hashchange", sync);
    };
  }, [sync]);
  const back = () => {
    if (at.current > 0) history.back();
    else {
      history.pushState(null, "", location.pathname + location.search);
      sync();
    }
  };
  const setGuide = (guide: boolean) => go({ ...shown.current, guide }, !guide);
  return { ...view, page: pageOf(view), back, setGuide };
}

export default function App() {
  useLang(); // 換語言時從這裡整棵重畫
  const [override, setOverride] = useState<Override>(INITIAL_OVERRIDE);
  const { now, day, seasons, computed, live, vehicles, etas } = useBuses(override);
  const { hash, page, gone, back, setGuide } = usePages();
  const wide = useWide();
  const [infoView, setInfoView] = useState<Timetable | null>(null);
  const [justAllowed, setJustAllowed] = useState(false);
  const closeGuide = (geo?: "on" | "off") => {
    markOnboardingSeen();
    if (geo) setGeoPref(geo);
    setJustAllowed(geo === "on");
    setGuide(false);
    // 看完就把 ?onboarding 測試參數拿掉，重新整理不會再出現
    const u = new URL(location.href);
    if (u.searchParams.has("onboarding")) {
      u.searchParams.delete("onboarding");
      history.replaceState(history.state, "", u);
    }
  };

  useEffect(() => trackPage(page), [page]);
  // 按下去的回饋：全站的按鈕、連結共用一組監聽
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(PRESSABLE);
      if (el) pressDown(el);
    };
    // iPhone 的 Safari 要有 touchstart 監聽，按鈕按下的樣式（:active）才會出現
    const touch = () => {};
    addEventListener("touchstart", touch, { passive: true });
    addEventListener("pointerdown", down);
    addEventListener("pointerup", pressUp);
    addEventListener("pointercancel", pressUp);
    return () => {
      removeEventListener("touchstart", touch);
      removeEventListener("pointerdown", down);
      removeEventListener("pointerup", pressUp);
      removeEventListener("pointercancel", pressUp);
    };
  }, []);

  const testSlot = TEST_MODE || override.on ? (
    <div className="px-4 pt-4">
      {override.on && (
        <p className="pb-2 text-end text-sm text-text-secondary">
          測試時間 <span className="font-semibold text-text-primary tnum">{fmt(now)}</span>
        </p>
      )}
      {TEST_MODE && (
        <TestPanel override={override} now={now} day={day} onChange={setOverride} />
      )}
    </div>
  ) : null;

  // 首頁看過之後一直留著（藏起來）：返回時方向、位置、車都還是原本的樣子，不必重新定位、重畫。
  // 看過使用說明就重來：剛才可能允許了定位
  const homeSeen = useRef(false);
  if (page === "home") homeSeen.current = true;
  if (page === "guide") homeSeen.current = false;

  const screen = (name: Page): ReactNode => {
    if (name === "guide") return <Onboarding onDone={closeGuide} />;
    if (name === "info")
      return (
        <ScheduleInfo
          view={infoView && seasons.includes(infoView.season) ? infoView : day}
          day={day}
          seasons={seasons}
          onView={setInfoView}
          now={now}
          focus={hash === "ride" ? "rules" : undefined}
          onGuide={() => setGuide(true)}
          onBack={wide ? undefined : back}
          testSlot={testSlot}
        />
      );
    const no = name.slice("route-".length);
    return (
      <BusRouteRealtime
        no={no}
        today={day.suspended ? undefined : computed.find(({ r }) => r.no === no)}
        now={now}
        day={day}
        vehicles={vehicles[no] ?? NO_VEHICLES}
        etas={etas[no]}
        testMins={override.on ? override.mins : undefined}
        liveStatus={live.status}
        onBack={wide ? undefined : back}
        testSlot={testSlot}
        wide={wide}
      />
    );
  };

  // 自動適應：手機（360～430px）滿版，版面不變。
  //   平板直放、摺疊手機展開直放（640～1023）：仍是單欄；首頁放寬到 720px，讓三張路線摘要能橫排
  //   寬螢幕（≥ 1024，或摺疊手機展開橫放）：左邊收合側邊欄，右邊各頁改寬版（首頁最寬 1200、路線頁 1100、班表與規定 1100）；介紹頁維持 560px 置中，畫面很矮時左右並排、放寬到 960px
  // 左右與上下都留 safe area（瀏海、圓角、橫放時的側邊）
  // 每一頁各自有寬度與留白，都是整個畫面寬：換頁時才能整頁推進、推出（stage.ts）
  const guide = page === "guide";
  const box = (width: string) =>
    `min-h-dvh w-full ${width} pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] ${wide && !guide ? "lg:px-4" : "mx-auto pl-[env(safe-area-inset-left)]"}`;
  const column = (
    // 寬螢幕的內容貼齊左側側邊欄（不整塊置中，大螢幕上才不會和側邊欄隔一大段）
    <>
      {homeSeen.current && (
        <div data-layer="home" data-on={page === "home" || undefined} hidden={page !== "home"}>
          <div className={box("max-w-[560px] sm:max-w-[720px] lg:max-w-[1200px]")}>
            <StationsOverview computed={computed} day={day} now={now} vehicles={vehicles} liveStatus={live.status} testSlot={testSlot} justAllowed={justAllowed} />
          </div>
        </div>
      )}
      {/* 排序固定：同一頁去了又回來，元素不搬家 */}
      {[...gone, page].sort().map(
        (name) =>
          name !== "home" && (
            <div key={name} data-layer={name} data-on={name === page || undefined}>
              <div className={box(name === "guide" ? "max-w-[560px] split:max-w-[960px]" : "max-w-[560px] lg:max-w-[1100px]")}>{screen(name)}</div>
            </div>
          ),
      )}
    </>
  );
  return (
    <div className="min-h-dvh select-none">
      {wide && !guide ? (
        <div className="flex">
          <SideRail page={page} computed={computed} vehicles={vehicles} now={now} />
          <div className="min-w-0 flex-1">{column}</div>
        </div>
      ) : (
        // 換頁時推到畫面外的那一頁不能算進文件寬度，不然 iPhone 會把整個畫面縮小（stage.ts）
        <div data-stage className="relative overflow-x-clip">
          {column}
        </div>
      )}
    </div>
  );
}
