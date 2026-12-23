// 第一次打開時的介紹：三張卡，最後一張說明為什麼用定位，按「允許定位」才會跳出瀏覽器的權限詢問。
// 看過後記在這台裝置（localStorage）；班表與規定頁的「定位與隱私」可以再打開。
import { LocateFixed } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import logo from "@/assets/logo-buswhere.svg";
import { LangButton } from "@/components/bus/LangButton";
import { Phr } from "@/components/bus/Phr";
import { StopGlow } from "@/components/bus/BusMarker";
import { StationRouteMatrix } from "@/components/bus/StationRouteMatrix";
import { buildVehicles } from "@/components/bus/vehicles";
import { FADE, TRAVEL } from "@/components/bus/motion";
import { guideStep } from "@/components/bus/transitions";
import { BUS_DATA } from "@/data";
import { DOWN_STOPS } from "@/geo";
import type { Computed } from "@/logic";
import type { LiveBus } from "@/live";
import { getLang, tr } from "@/i18n";
import { cn } from "@/lib/utils";

type Props = {
  /** geo：使用者在最後一張的選擇；略過則為 undefined */
  onDone: (geo?: "on" | "off") => void;
};

const btn = "flex h-12 w-full cursor-pointer items-center justify-center rounded-full text-base font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring";
const primary = cn(btn, "border border-edge bg-primary text-on-primary shadow-pill-active");
const quiet = cn(btn, "text-text-secondary");

export function Onboarding({ onDone }: Props) {
  // ?onboarding=2 直接打開第 2 張（截圖、討論用）
  const [step, setStep] = useState(() => Math.min(2, Math.max(0, (Number(new URLSearchParams(location.search).get("onboarding")) || 1) - 1)));
  const cards: { art: ReactNode; title: string; body: ReactNode }[] = [
    {
      // 陰影用 CSS、不寫在 SVG 裡：iPhone Safari 會把 SVG 濾鏡畫成低解析點陣，圓角變鋸齒
      art: (
        <img src={logo} alt="" width={140} height={140} className="m-1 rounded-[12.5%] shadow-numo motion-safe:animate-[ob-pop_var(--move)_var(--spring)_both]" />
      ),
      title: tr("校車在哪裡？", "Where’s the bus?"),
      body: (
        <>
          {tr("政大校園公車 1、2、3 路", "NCCU campus Routes 1, 2 and 3.")}
          <br />
          {tr("現在開到哪一站，一張圖看完。", "See where every bus is, on one map.")}
        </>
      ),
    },
    {
      art: <Demo />,
      title: tr("怎麼看這張圖", "How to read the map"),
      body: (
        <>
          {tr("每條直線是一條路線，左邊是站名。", "Each line is a route.")}
          <br />
          {tr("上方切換去程（上山）或返程（下山）。", "Switch uphill or downhill at the top.")}
        </>
      ),
    },
    {
      art: (
        <span className="grid size-28 place-items-center rounded-full bg-surface shadow-crater">
          <LocateFixed className="size-12 text-accent-text" strokeWidth={2} aria-hidden="true" />
        </span>
      ),
      title: tr("用位置幫你選方向", "Use your location"),
      body: (
        <>
          <p>
            <Phr text={tr(`人在${DOWN_STOPS.join("、")}，多半是要下山，會直接打開返程。`, "At most stops up the hill, we’ll show downhill buses first.")} />
          </p>
          <ul role="list" className="mt-4 grid gap-2 text-start text-sm">
            <Point>{tr("只在這支手機上找最近的站牌，位置不上傳、不儲存。", "The nearest stop is found on this device. Your location is never uploaded or stored.")}</Point>
            <Point>{tr("打開或回到首頁時查一次，不在背景追蹤。", "Checked once when you open or return to the home page. No background tracking.")}</Point>
            <Point>{tr("不允許也能用：預設去程，隨時可手動切換。", "Works without it too: starts on uphill, and you can switch anytime.")}</Point>
          </ul>
        </>
      ),
    },
  ];
  const last = step === cards.length - 1;
  const card = cards[step];

  return (
    // 高度用 svh（扣掉 Safari 網址列後的可視高度），按鈕固定在底部，插圖區吃剩下的空間。
    // App 外層已處理 safe area，這裡不重複加；桌機同樣在 560px 的欄內置中
    <main
      aria-labelledby="ob-title"
      className="flex h-[calc(100svh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[520px] flex-col overflow-hidden px-6 pb-5 pt-3"
    >
      <div className="flex h-10 shrink-0 items-center justify-between">
        <LangButton />
        {!last && (
          <button type="button" className="cursor-pointer px-2 text-sm font-medium text-text-secondary" onClick={() => guideStep(() => setStep(cards.length - 1))}>
            {tr("略過", "Skip")}
          </button>
        )}
      </div>

      <div key={step} data-guide-card className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 text-center">
        <div className="grid min-h-0 place-items-center" aria-hidden="true">
          {card.art}
        </div>
        <h1 id="ob-title" className="text-[28px] font-bold leading-tight text-text-primary">
          {card.title}
        </h1>
        <div className="max-w-[320px] text-base leading-[1.6] text-text-secondary">{card.body}</div>
      </div>

      <div className="grid shrink-0 gap-2 pt-4">
        <ol aria-label={tr(`第 ${step + 1} 張，共 ${cards.length} 張`, `Page ${step + 1} of ${cards.length}`)} className="mb-2 flex justify-center gap-2">
          {cards.map((_, i) => (
            <li key={i} aria-hidden="true" className={cn("h-2 rounded-full transition-all duration-(--move) ease-(--glide)", i === step ? "w-6 bg-primary" : "w-2 bg-placeholder")} />
          ))}
        </ol>
        {last ? (
          <>
            <button type="button" className={primary} onClick={() => onDone("on")}>
              <LocateFixed className="me-2 size-5" aria-hidden="true" />
              {tr("允許定位", "Allow location")}
            </button>
            <button type="button" className={quiet} onClick={() => onDone("off")}>
              {tr("先不要", "Not now")}
            </button>
          </>
        ) : (
          <button type="button" className={primary} onClick={() => guideStep(() => setStep(step + 1))}>
            {tr("下一步", "Next")}
          </button>
        )}
      </div>
    </main>
  );
}

function Point({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
      <span>{children}</span>
    </li>
  );
}

// ── 第二張：用首頁同一個路線圖元件，餵和即時資料同格式的劇本 ──
// 2 路從行政大樓上山的前 4 站。每一步是一次「資料更新」，車怎麼動完全由路線圖自己的動效決定。

const ROUTE = BUS_DATA.weekday.find((r) => r.id === "2")!;
const DEMO_STOPS = ROUTE.stops.slice(0, 4);
const DEMO_ROUTE = { ...ROUTE, stops: DEMO_STOPS };
// 圓牌下的數字固定顯示 4'
const DEMO_C: Computed = { queue: "", isClosed: false, notYet: false, diff: 4, bus: "10:20", later: [] };

type Step = { bus: LiveBus; hold: number };
const at = (i: number, onStop: boolean): LiveBus => ({ id: "demo", no: "2", dir: "up", stop: DEMO_STOPS[i], onStop });
// 停站多停一下：車依資料間隔滑行，進站後還有約半秒停在站上，看得出「停靠」
const SCRIPT: Step[] = DEMO_STOPS.flatMap((_, i) => [
  { bus: at(i, true), hold: TRAVEL + 2000 },
  ...(i < DEMO_STOPS.length - 1 ? [{ bus: at(i, false), hold: TRAVEL + 1000 }] : []),
]);

/** 依劇本推進；App 切到背景時暫停。一輪結束先淡出，換新的一輪再淡入（不倒著滑回起點） */
function useScript() {
  const [n, setN] = useState(0);
  const [round, setRound] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  useEffect(() => {
    if (hidden) return;
    const last = n === SCRIPT.length - 1;
    const t = setTimeout(() => {
      if (!last) return setN(n + 1);
      setFading(true);
      setTimeout(() => {
        setRound((r) => r + 1);
        setN(0);
        setFading(false);
      }, FADE);
    }, SCRIPT[n].hold);
    return () => clearTimeout(t);
  }, [n, hidden]);
  return { step: SCRIPT[n], round, fading };
}

function Demo() {
  const { step, round, fading } = useScript();
  // 圖例和車、站點同一刻換
  const shown = step.bus.onStop ? "stop" : "move";
  // 沒輪到的說明只淡到 75%：再淡文字對比就低於 4.5:1
  const row = (on: boolean) => cn("flex items-center gap-3 text-start transition-opacity", on ? "opacity-100" : "opacity-75");
  return (
    <div className="flex items-center gap-4">
      <div className={cn("transition-opacity", getLang() === "en" ? "w-[188px]" : "w-[164px]")} style={{ opacity: fading ? 0 : 1, transitionDuration: `${FADE}ms` }}>
        <StationRouteMatrix key={round} routes={[{ r: DEMO_ROUTE, c: DEMO_C }]} stations={{ up: DEMO_STOPS, down: [] }} dir="up" vehicles={buildVehicles([DEMO_ROUTE], [step.bus])} known now={600} />
      </div>
      <ul role="list" className="grid gap-4 text-sm text-text-primary">
        <li className={row(shown === "stop")}>
          <span className="grid w-9 place-items-center">
            <StopGlow />
          </span>
          {tr("停在這一站", "At this stop")}
        </li>
        <li className={row(shown === "move")}>
          <span className="grid w-9 place-items-center">
            {/* 和路線圖上一樣：線連回剛離開的站，點是車 */}
            <span className="relative h-8 w-1">
              <span className="car-trail absolute inset-0 rounded-full" />
              <span className="stop-core absolute -bottom-1 left-1/2 size-3.5 -translate-x-1/2 rounded-full" />
            </span>
          </span>
          {tr("開往下一站", "On the way")}
        </li>
        <li className={row(shown === "move")}>
          <span className="grid w-9 place-items-center">
            <span className="size-3.5 rounded-full stop-pale" />
          </span>
          {tr("下一站", "Next stop")}
        </li>
        <li className={row(true)}>
          <span className="grid w-9 place-items-center font-bold tnum">4'</span>
          {tr("幾分後發車", "Min to depart")}
        </li>
      </ul>
    </div>
  );
}
