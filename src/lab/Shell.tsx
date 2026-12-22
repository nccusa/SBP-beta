// 試驗台外殼：電腦上中間是 iPhone 15，左邊選項目、右邊看評估與調參數；手機上改成上面畫面、下面控制。
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { DirectionSegmentedControl } from "@/components/bus/DirectionSegmentedControl";
import { cn } from "@/lib/utils";
import { ITEMS, SKIPPED, defaults, loadConfig, saveConfig, type Config, type Decision, type Id, type Item, type ToFrame, type ToShell } from "./registry";

const PHONE = { w: 393, h: 852, bar: 54 };
const btn = "min-h-11 cursor-pointer rounded-full border border-edge bg-surface px-4 text-sm font-bold text-text-primary shadow-tag outline-none focus-visible:ring-2 focus-visible:ring-ring";
const DECISIONS: { value: Decision; label: string }[] = [
  { value: "yes", label: "導入" },
  { value: "maybe", label: "再想想" },
  { value: "no", label: "不要" },
];
const DEC_TEXT: Record<Decision, string> = { yes: "導入", maybe: "再想想", no: "不要" };

/** 滑桿：綠色是已選的範圍，沒選的部分淺灰（瀏覽器預設會把它畫成深灰） */
const RANGE_CSS = `.lab-range{appearance:none;height:28px;background:linear-gradient(to right,var(--primary) var(--at),var(--figma-placeholder) var(--at)) center/100% 4px no-repeat;border-radius:99px;outline-offset:2px;cursor:pointer}
.lab-range::-webkit-slider-thumb{appearance:none;width:22px;height:22px;border-radius:99px;background:#fff;border:1px solid #0000001f;box-shadow:0 1px 4px #00000040}
.lab-range::-moz-range-thumb{width:20px;height:20px;border-radius:99px;background:#fff;border:1px solid #0000001f;box-shadow:0 1px 4px #00000040}`;

function useMedia(q: string) {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => set(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
}
function useHeight() {
  const [h, set] = useState(() => innerHeight);
  useEffect(() => {
    const f = () => set(innerHeight);
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return h;
}

/** 貼回對話用的文字 */
function report(cfg: Config) {
  const line = (it: Item) => `- ${it.name}：${it.params.map((x) => `${x.label} ${x.kind === "choice" ? x.options.find((o) => o.value === cfg[it.id].p[x.key])?.label : `${cfg[it.id].p[x.key]}${x.unit ?? ""}`}`).join("、")}`;
  const group = (d: Decision) => ITEMS.filter((it) => cfg[it.id].decision === d);
  return (["yes", "maybe", "no"] as const)
    .filter((d) => group(d).length)
    .map((d) => `【${DEC_TEXT[d]}】\n${group(d).map((it) => (d === "no" ? `- ${it.name}` : line(it))).join("\n")}`)
    .join("\n\n");
}

export function Shell({ srcdoc }: { srcdoc: string }) {
  const wide = useMedia("(min-width: 1100px)");
  const height = useHeight();
  const [cfg, setCfg] = useState(loadConfig);
  const [sel, setSel] = useState<Id>("nav");
  const [speed, setSpeed] = useState("1");
  const [on, setOn] = useState(true);
  const [dark, setDark] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [reduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const frame = useRef<HTMLIFrameElement>(null);
  const item = ITEMS.find((x) => x.id === sel)!;

  const send = useCallback((m: ToFrame) => frame.current?.contentWindow?.postMessage(m, "*"), []);
  useEffect(() => {
    const f = (e: MessageEvent<ToShell>) => {
      if (e.source !== frame.current?.contentWindow || e.data?.lab !== 1) return;
      if (e.data.t === "ready") setReady(true);
      else setPlaying(e.data.on);
    };
    addEventListener("message", f);
    return () => removeEventListener("message", f);
  }, []);
  useEffect(() => {
    if (ready) send({ lab: 1, t: "cfg", cfg, sel, speed: Number(speed), on, dark });
    saveConfig(cfg);
  }, [ready, cfg, sel, speed, on, dark, send]);

  const pick = (id: Id) => {
    setSel(id);
    setText(null);
    send({ lab: 1, t: "cfg", cfg, sel: id, speed: Number(speed), on, dark });
    send({ lab: 1, t: "play", id });
  };
  const compare = (v: boolean) => {
    setOn(v);
    send({ lab: 1, t: "cfg", cfg, sel, speed: Number(speed), on: v, dark });
    send({ lab: 1, t: "play", id: sel });
  };
  const setP = (k: string, v: number | string) => setCfg((c) => ({ ...c, [sel]: { ...c[sel], p: { ...c[sel].p, [k]: v } } }));
  const decide = (d: Decision) => setCfg((c) => ({ ...c, [sel]: { ...c[sel], decision: d } }));
  const copy = async () => {
    const t = report(cfg);
    setText(t);
    try {
      await navigator.clipboard.writeText(t);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false); // 不能寫剪貼簿時，下面的文字框可以自己選取
    }
  };

  const scale = wide ? Math.min(1, (height - 116) / (PHONE.h + 20)) : 1;
  const screen = <iframe ref={frame} title="手機畫面預覽" srcDoc={srcdoc} className="block w-full flex-1 border-0" />;

  const bar = (
    <div className="grid grid-cols-[1fr_auto] items-center gap-2">
      <DirectionSegmentedControl
        label="比較"
        value={on ? "new" : "now"}
        onChange={(v) => compare(v === "new")}
        options={[
          { value: "now", label: "現在的樣子" },
          { value: "new", label: "加上動畫" },
        ]}
      />
      <button type="button" className={cn(btn, "bg-primary text-on-primary")} onClick={() => send({ lab: 1, t: "play", id: sel })}>
        {playing ? "重新播放" : "播放"}
      </button>
    </div>
  );

  const list = (
    <nav aria-label="動畫項目" className={wide ? "grid gap-1.5" : "-ml-4 flex min-w-0 gap-2 overflow-x-auto py-1 pl-4 [scrollbar-width:none]"}>
      {ITEMS.map((it, i) => {
        const d = cfg[it.id].decision;
        const cur = it.id === sel;
        return (
          <button
            key={it.id}
            type="button"
            aria-pressed={cur}
            onClick={() => pick(it.id)}
            className={cn(
              "flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              cur ? "border-primary bg-primary-pale" : "border-transparent hover:bg-track/50",
            )}
          >
            <span className="w-5 text-center text-sm font-bold text-text-secondary tnum">{i + 1}</span>
            <span className="min-w-0 flex-1 whitespace-nowrap text-sm font-bold text-text-primary">{it.name}</span>
            {wide && <span className={cn("text-xs", d === "yes" ? "font-bold text-text-primary" : "text-text-secondary")}>{DEC_TEXT[d]}</span>}
          </button>
        );
      })}
    </nav>
  );

  const detail = (
    <div className="grid gap-4">
      <header className="grid gap-1">
        <h2 className="text-[20px] font-bold leading-tight text-text-primary">{item.name}</h2>
        <p className="text-sm text-text-secondary">
          {item.where}・{item.level}
        </p>
      </header>
      <DirectionSegmentedControl label="你的決定" value={cfg[sel].decision} onChange={decide} options={DECISIONS} />
      <div className="grid gap-3.5">
        {item.params.map((x) =>
          x.kind === "choice" ? (
            <div key={x.key} className="grid gap-1.5">
              <span className="text-sm text-text-primary">{x.label}</span>
              <DirectionSegmentedControl label={x.label} value={String(cfg[sel].p[x.key])} onChange={(v) => setP(x.key, v)} options={x.options} />
            </div>
          ) : (
            <label key={x.key} className="grid gap-1">
              <span className="flex justify-between text-sm text-text-primary">
                {x.label}
                <span className="font-medium tnum">
                  {cfg[sel].p[x.key]} {x.unit}
                </span>
              </span>
              <input type="range" className="lab-range w-full" min={x.min} max={x.max} step={x.step} value={Number(cfg[sel].p[x.key])} style={{ "--at": `${((Number(cfg[sel].p[x.key]) - x.min) / (x.max - x.min)) * 100}%` } as CSSProperties} onChange={(e) => setP(x.key, Number(e.target.value))} />
            </label>
          ),
        )}
      </div>
      <button type="button" className={btn} onClick={() => setCfg((c) => ({ ...c, [sel]: { ...c[sel], p: defaults()[sel].p } }))}>
        這一項恢復預設
      </button>
      <dl className="grid gap-3 text-sm leading-[1.6]">
        {(
          [
            ["現在", item.now],
            ["加上之後", item.next],
            ["為什麼", item.why],
            ["代價", item.risk],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt className="font-bold text-text-primary">{k}</dt>
            <dd className="text-text-secondary">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );

  const view = (
    <div className="grid gap-3">
      <DirectionSegmentedControl label="速度" value={speed} onChange={setSpeed} options={[{ value: "0.2", label: "0.2×" }, { value: "0.5", label: "0.5×" }, { value: "1", label: "1×" }]} />
      <DirectionSegmentedControl label="深淺色" value={dark ? "d" : "l"} onChange={(v) => setDark(v === "d")} options={[{ value: "l", label: "淺色" }, { value: "d", label: "深色" }]} />
    </div>
  );

  const finish = (
    <div className="grid gap-2">
      <button type="button" className={btn} onClick={copy}>
        {copied ? "已複製，貼回對話給我" : "複製我的決定"}
      </button>
      {text && <textarea readOnly aria-label="我的決定" value={text} rows={8} onFocus={(e) => e.target.select()} className="w-full resize-none rounded-xl border border-border bg-background p-3 text-xs leading-[1.6] text-text-primary" />}
    </div>
  );

  const skipped = (
    <details className="text-sm">
      <summary className="cursor-pointer font-bold text-text-primary">評估過、不建議加的地方</summary>
      <dl className="mt-2 grid gap-2 leading-[1.6]">
        {SKIPPED.map(([k, v]) => (
          <div key={k}>
            <dt className="font-medium text-text-primary">{k}</dt>
            <dd className="text-text-secondary">{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );

  const intro = (
    <div className="grid gap-1">
      <h1 className="text-title3 text-text-primary">全站動畫試驗台</h1>
      <p className="text-sm leading-[1.6] text-text-secondary">選一項就會自動播放，也可以直接在手機畫面上操作。正在看的那一項加上你選「導入」的，會一起生效。</p>
      {reduced && <p className="text-sm leading-[1.6] text-text-secondary">你的裝置開了「減少動態效果」：這裡仍會播放，正式導入後會改成直接切換。</p>}
    </div>
  );

  // 手機畫面在兩種版面裡是同一個位置的同一個 iframe，換版面不會重新載入
  return (
    <div className={wide ? "mx-auto grid h-dvh max-w-[1360px] grid-cols-[minmax(260px,320px)_auto_minmax(300px,380px)] justify-between gap-8 px-8" : "flex h-dvh flex-col"}>
      <style>{RANGE_CSS}</style>
      {wide && (
        <aside className="-mx-4 flex min-h-0 flex-col gap-5 overflow-y-auto px-4 py-6 [scrollbar-width:thin]">
          {intro}
          {list}
          {finish}
          {skipped}
        </aside>
      )}
      <div key="phone" className={wide ? "grid content-center justify-items-center gap-5" : "flex min-h-0 flex-1 flex-col"}>
        <div className={wide ? "" : "flex min-h-0 flex-1 flex-col"} style={wide ? { width: PHONE.w * scale, height: PHONE.h * scale } : undefined}>
          <div
            className={cn("flex flex-col overflow-hidden", dark ? "bg-[#232323]" : "bg-[#f0f0f0]", wide ? "relative origin-top-left rounded-[55px] shadow-[0_0_0_10px_#1d1d1f,0_0_0_11px_#3a3a3c]" : "min-h-0 flex-1")}
            style={wide ? { width: PHONE.w, height: PHONE.h, transform: `scale(${scale})`, paddingTop: PHONE.bar } : undefined}
          >
            {wide && <span aria-hidden="true" className="absolute left-1/2 top-[11px] h-[34px] w-[122px] -translate-x-1/2 rounded-full bg-black" />}
            {screen}
          </div>
        </div>
        {wide && <div className="w-[353px] max-w-full">{bar}</div>}
      </div>
      {wide ? (
        <aside className="-mx-4 flex min-h-0 flex-col gap-5 overflow-y-auto px-4 py-6 [scrollbar-width:thin]">
          {detail}
          <div className="numo-divider shrink-0" />
          {view}
        </aside>
      ) : (
        <section aria-label="控制" className="relative z-10 grid shrink-0 gap-3 rounded-t-[24px] bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 shadow-popup">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            {list}
            <button type="button" aria-expanded={open} className="min-h-11 cursor-pointer px-2 text-sm font-bold text-text-secondary" onClick={() => setOpen(!open)}>
              {open ? "收起" : "調整"}
            </button>
          </div>
          {bar}
          {open && (
            <div className="-mx-4 grid max-h-[38dvh] gap-5 overflow-y-auto px-4 pb-2 pt-1">
              {detail}
              {view}
              {finish}
              {skipped}
              {intro}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
