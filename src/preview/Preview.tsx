// 動畫測試頁：左邊選動畫，右邊是一或兩支 iPhone 15，裡面跑的是正式頁的程式（preview-phone.html）。
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TIME } from "@/components/bus/time";
import { SCENES } from "./scenes";
import type { Phone } from "./phone";

type Theme = "light" | "dark";
type Look = Theme | "both";
type Size = "pt" | "real" | "fit";
type Shell = "safari" | "app";
type Times = [tap: number, fade: number, move: number, page: number];
const BASE: Times = [TIME.tap, TIME.fade, TIME.move, TIME.page];
const KNOBS = [
  ["按下", "按下去的回饋", 40, 200],
  ["變化", "淡入淡出、換色、換字、彈回", 100, 400],
  ["移動", "換位置、公車離站到站", 250, 900],
  ["換頁", "整頁推進、推出", 250, 1200],
] as const;

// iPhone 15：螢幕 393 × 852 pt（1179 × 2556 px、460 ppi），機身 71.6 × 147.6 mm
const W = 393;
const H = 852;
const MM = 460 / 3 / 25.4; // 1 mm 是幾 pt
const EDGE = Math.round(((71.6 * MM - W) / 2) * 10) / 10; // 螢幕到機身外緣
const STATUS = 59;
const TOOLBAR = 134; // Safari 網址列在下方、展開時；剩下的網頁高度是 659
const FRAME = { w: W + EDGE * 2, h: H + EDGE * 2 };

/** 這台電腦的螢幕一英吋有幾個 CSS px，先用常見的 13 吋筆電猜，再由使用者拿手機比對 */
const guessPpi = () => (screen.width <= 1512 ? Math.round(Math.hypot(screen.width, screen.height) / 13.4) : 109);

const GROUPS = [...new Set(SCENES.map((s) => s.group))];

export function Preview() {
  const [id, setId] = useState(() => SCENES.find((s) => s.id === location.hash.slice(1))?.id ?? SCENES[0].id);
  const [look, setLook] = useState<Look>(() => (innerWidth >= FRAME.w * 2 + 340 ? "both" : "light"));
  const [rate, setRate] = useState(1);
  const [size, setSize] = useState<Size>("pt");
  const [shell, setShell] = useState<Shell>("safari");
  const [loop, setLoop] = useState(false);
  const [ppi, setPpi] = useState(guessPpi);
  const [times, setTimes] = useState(BASE); // 拉桿現在的位置
  const [used, setUsed] = useState(BASE); // 手機正在用的；停下來才換
  const [specs, setSpecs] = useState<Phone["specs"]>({});
  const [say, setSay] = useState("");
  const [area, setArea] = useState({ w: innerWidth, h: innerHeight });
  const phones = useRef(new Map<Theme, Phone>());
  const timer = useRef<number>(undefined);
  const round = useRef(0);
  const again = useRef(() => {});
  const now = useRef({ id, rate, loop });
  now.current = { id, rate, loop };

  const play = useCallback(() => {
    clearTimeout(timer.current);
    const me = ++round.current;
    let left = phones.current.size;
    let waiting = left;
    let start = () => {};
    const together = new Promise<void>((r) => (start = r));
    let first = true;
    for (const p of phones.current.values()) {
      const lead = first;
      first = false;
      p.rate(now.current.rate);
      p.play(now.current.id, (e) => {
        if (me !== round.current) return;
        if (lead && e.say) setSay(e.say);
        // 兩支都擺好起始畫面才一起開演
        if (e.ready && --waiting === 0) start();
        // 兩支都演完才算完，重播時才會一起開始
        if (e.done && --left === 0) {
          setSay("播完了");
          if (now.current.loop) timer.current = window.setTimeout(() => again.current(), 900);
        }
      }, together);
    }
  }, []);

  again.current = play;

  const pick = (next: string) => {
    now.current.id = next;
    setId(next);
    history.replaceState(null, "", `#${next}`);
    play();
  };

  // 手機準備好、或多出一支手機時，全部從頭一起播
  const ready = useCallback((t: Theme, p: Phone | null) => {
    if (p) phones.current.set(t, p);
    else phones.current.delete(t);
    if (p) {
      setSpecs(p.specs);
      play();
    }
  }, [play]);

  useEffect(() => {
    const t = setTimeout(() => setUsed(times), 250);
    return () => clearTimeout(t);
  }, [times]);

  useEffect(() => {
    phones.current.forEach((p) => p.rate(rate));
  }, [rate]);
  useEffect(() => {
    const onResize = () => setArea({ w: innerWidth, h: innerHeight });
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement).closest("button,input")) return;
      e.preventDefault();
      play();
    };
    addEventListener("resize", onResize);
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("resize", onResize);
      removeEventListener("keydown", onKey);
      clearTimeout(timer.current);
    };
  }, [play]);

  const themes: Theme[] = look === "both" ? ["light", "dark"] : [look];
  const side = area.w >= 900;
  const room = { w: (area.w - (side ? 340 : 32) - (themes.length - 1) * 24) / themes.length, h: area.h - 48 };
  const scale = size === "pt" ? 1 : size === "real" ? ppi / (460 / 3) : Math.min(1, room.w / FRAME.w, room.h / FRAME.h);

  return (
    <div className="flex min-h-dvh select-none flex-col text-text-primary min-[900px]:flex-row">
      <aside className="flex flex-col gap-4 border-border p-4 min-[900px]:sticky min-[900px]:top-0 min-[900px]:h-dvh min-[900px]:w-[292px] min-[900px]:shrink-0 min-[900px]:overflow-y-auto min-[900px]:border-r">
        <h1 className="text-lg font-bold">動畫測試</h1>
        <div className="grid gap-2">
          <Pick label="外觀" value={look} onChange={setLook} options={[["light", "淺色"], ["dark", "深色"], ["both", "並排"]]} />
          <Pick label="速度" value={rate} onChange={setRate} options={[[1, "1×"], [0.5, "0.5×"], [0.25, "0.25×"], [0.1, "0.1×"]]} />
          <Pick label="大小" value={size} onChange={setSize} options={[["pt", "393×852"], ["real", "實體"], ["fit", "整支"]]} />
          <Pick label="開啟" value={shell} onChange={setShell} options={[["safari", "Safari"], ["app", "主畫面"]]} />
          {size === "real" && (
            <label className="grid gap-1 text-xs text-text-secondary">
              把 iPhone 15 貼著螢幕比，拖到一樣大
              <input type="range" min={80} max={180} step={0.5} value={ppi} onChange={(e) => setPpi(Number(e.target.value))} className="w-full accent-primary" />
            </label>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={play} className="h-9 flex-1 cursor-pointer rounded-full bg-primary text-sm font-bold text-on-primary outline-none focus-visible:ring-2 focus-visible:ring-text-primary">
            重播
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 text-sm">
            <input type="checkbox" checked={loop} onChange={(e) => { setLoop(e.target.checked); now.current.loop = e.target.checked; if (e.target.checked && say === "播完了") play(); }} className="size-4 accent-primary" />
            循環
          </label>
        </div>
        <section aria-label="全站動畫時間" className="grid gap-2 border-y border-border py-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-text-secondary">全站動畫時間</h2>
            <button type="button" disabled={times.join() === BASE.join()} onClick={() => setTimes(BASE)} className="cursor-pointer rounded-md px-1.5 text-xs text-accent-text outline-none focus-visible:ring-2 focus-visible:ring-text-primary disabled:invisible">
              還原
            </button>
          </div>
          {KNOBS.map(([name, hint, min, max], i) => (
            <label key={name} className="grid gap-0.5 text-sm">
              <span className="flex items-baseline gap-2">
                <span className="font-bold">{name}</span>
                <span className="flex-1 text-xs text-text-secondary">{hint}</span>
                <span className="tnum">{times[i]} ms</span>
              </span>
              <input type="range" min={min} max={max} step={10} value={times[i]} onChange={(e) => setTimes(times.map((t, k) => (k === i ? Number(e.target.value) : t)) as Times)} className="w-full accent-primary" />
            </label>
          ))}
        </section>
        <nav aria-label="動畫" className="grid gap-3">
          {GROUPS.map((g) => (
            <section key={g} aria-label={g}>
              <h2 className="px-2 pb-1 text-xs font-bold text-text-secondary">{g}</h2>
              <ul role="list">
                {SCENES.filter((s) => s.group === g).map((s) => {
                  const on = s.id === id;
                  return (
                    <li key={s.id} className={cn("rounded-xl", on && "bg-tag-frequency")}>
                      <button type="button" aria-pressed={on} onClick={() => pick(s.id)} className={cn("w-full cursor-pointer rounded-xl px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-text-primary", on ? "font-bold" : "hover:bg-tag-frequency")}>
                        {s.name}
                      </button>
                      {on && (
                        <div className="grid gap-1.5 px-2 pb-2 text-xs text-text-secondary">
                          <p>{s.when}</p>
                          <p role="status" className="font-bold text-accent-text">{say}</p>
                          <dl className="grid gap-0.5">
                            {(specs[s.id] ?? s.spec).map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-2">
                                <dt>{k}</dt>
                                <dd className="text-end text-text-primary tnum">{v}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
      <main className="flex min-w-0 flex-1 justify-center gap-6 overflow-x-auto p-6 [justify-content:safe_center]">
        {themes.map((t) => (
          <Device key={t} theme={t} scale={scale} shell={shell} times={used.join()} onReady={ready} />
        ))}
      </main>
    </div>
  );
}

function Pick<T extends string | number>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2 text-sm">
      <span className="w-8 shrink-0 text-xs text-text-secondary">{label}</span>
      <div className="flex flex-1 rounded-lg bg-tag-frequency p-0.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            className={cn("h-7 flex-1 cursor-pointer rounded-md text-xs tnum outline-none focus-visible:ring-2 focus-visible:ring-text-primary", v === value && "bg-surface font-bold shadow-tag")}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Device({ theme, scale, shell, times, onReady }: { times: string; theme: Theme; scale: number; shell: Shell; onReady: (t: Theme, p: Phone | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    // 手機頁載入完會通知；也可能在這裡掛上監聽之前就好了
    const hook = () => {
      const p = frame.current?.contentWindow?.phone;
      if (p) onReady(theme, p);
      return !!p;
    };
    const on = (e: MessageEvent) => {
      if (e.data === "phone-ready" && e.source === frame.current?.contentWindow) hook();
    };
    addEventListener("message", on);
    hook();
    return () => {
      removeEventListener("message", on);
      onReady(theme, null);
    };
  }, [theme, times, onReady]);
  const dark = theme === "dark";
  const bg = dark ? "#232323" : "#F0F0F0"; // 同 theme.ts 給 Safari 的底色
  const ink = dark ? "#fff" : "#000";
  const safari = shell === "safari";
  return (
    <figure aria-label={`iPhone 15，${dark ? "深色" : "淺色"}`} className="shrink-0" style={{ width: FRAME.w * scale, height: FRAME.h * scale }}>
      <div className="relative origin-top-left" style={{ width: FRAME.w, height: FRAME.h, scale: String(scale), padding: EDGE, borderRadius: 55 + EDGE, background: "#101012", boxShadow: "inset 0 0 0 2px #6e6e73, inset 0 0 0 5px #2a2a2c, 0 12px 40px #00000033" }}>
        <div className="relative overflow-hidden" style={{ width: W, height: H, borderRadius: 55, background: bg, color: ink }}>
          <div aria-hidden="true" className="relative flex items-center justify-between px-8 pt-1" style={{ height: STATUS }}>
            <span className="w-16 text-center text-[17px] font-semibold">14:02</span>
            <span className="absolute left-1/2 top-[11px] h-[37px] w-[126px] -translate-x-1/2 rounded-full bg-black" />
            <StatusIcons />
          </div>
          <iframe key={times} ref={frame} data-times={times} title={`正式頁，${dark ? "深色" : "淺色"}`} src={`./preview-phone.html?preview&theme=${theme}`} className="block border-0" style={{ width: W, height: safari ? H - STATUS - TOOLBAR : H - STATUS }} />
          {safari && <SafariBar dark={dark} />}
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-1/2 h-[5px] w-[139px] -translate-x-1/2 rounded-full" style={{ background: ink }} />
        </div>
      </div>
    </figure>
  );
}

function StatusIcons() {
  return (
    <svg width="78" height="13" viewBox="0 0 78 13" fill="currentColor">
      <path d="M1 8h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Zm5-2h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm5-2.500h2a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V4.500a1 1 0 0 1 1-1ZM16 1h2a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1Z" />
      <path d="M34.500 1c3 0 5.700 1.200 7.700 3.100l-1.600 1.700a8.800 8.800 0 0 0-12.200 0l-1.600-1.700A11 11 0 0 1 34.500 1Zm0 4c1.900 0 3.600.7 4.900 1.900l-1.700 1.700a4.700 4.700 0 0 0-6.400 0l-1.700-1.700A7.100 7.100 0 0 1 34.500 5Zm0 4c.8 0 1.500.3 2.100.8l-2.100 2.200-2.100-2.200c.6-.5 1.300-.8 2.100-.8Z" />
      <rect x="50.500" y=".5" width="23" height="12" rx="3.800" fill="none" stroke="currentColor" opacity=".4" />
      <rect x="52" y="2" width="20" height="9" rx="2.500" />
      <path d="M75 4.500v4c.8-.3 1.400-1.100 1.400-2s-.6-1.700-1.400-2Z" opacity=".5" />
    </svg>
  );
}

/** Safari 下方的網址列與工具列（展開時） */
function SafariBar({ dark }: { dark: boolean }) {
  const icons: ReactNode[] = [
    <path key="b" d="m14 5-7 7 7 7" />,
    <path key="f" d="m10 5 7 7-7 7" opacity=".3" />,
    <path key="s" d="M12 15V3m-4 4 4-4 4 4M8 10H5v11h14V10h-3" />,
    <path key="k" d="M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2Zm0 0v14" />,
    <path key="t" d="M8 8V4h12v12h-4M4 8h12v12H4Z" />,
  ];
  return (
    <div aria-hidden="true" className="border-t" style={{ height: TOOLBAR, borderColor: dark ? "#ffffff1a" : "#0000001a", background: dark ? "#1c1c1e" : "#f8f8f8" }}>
      <div className="mx-4 mt-2 grid h-[46px] place-items-center rounded-[14px] text-[17px]" style={{ background: dark ? "#3a3a3c" : "#fff", boxShadow: "0 2px 10px #0000001a" }}>
        shuttdule.nccusa.tw
      </div>
      <div className="flex justify-between px-6 pt-2.5 text-[#007aff]">
        {icons.map((x, i) => (
          <svg key={i} width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round">
            {x}
          </svg>
        ))}
      </div>
    </div>
  );
}
