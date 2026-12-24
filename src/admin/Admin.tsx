// 開發用檢視頁。內容全部是公開資料（臺北市公車開放資料、程式內建的班表與站牌），不放任何金鑰；
// 只在本機用（npm run dev），不上正式網站。
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BUS_DATA, HOLIDAYS_UNTIL, INFO, type Dir, type Route } from "@/data";
import { DAYS, GRACE_MINS, LIVE_LEAD, LIVE_TAIL, QUEUE_SWITCH, dayParam, fmt, isPast, liveWindow, serviceHours, taipeiClock, toMins, type Day } from "@/logic";
import { BASE, GPS_MAX_AGE, FETCH_TIMEOUT, KEEP_ON_ERROR, MOVING_MAX_AGE, POLL_MS, STOP, fetchRaw, mergeGps, type BusData, type LoadStat } from "@/live";
import { busyDirs } from "@/components/bus/vehicles";
import { MARK_TEXT, stopsOf } from "@/components/bus/realtime";
import { DOWN_STOPS, MARK_METERS, NEAR_METERS, STOP_COORDS, dirForStop, getGeoPref, locateOnce, meters, nearestStop } from "@/geo";
import { DIRS, mockSnapshot, placeOf, routeStatus, screenOf, snapshot, today, traceAll, type Snapshot, type Trace } from "./pipeline";
import { locateConstants } from "./constants";

const params = new URLSearchParams(location.search);
const TEST = /^(\d{1,2}):(\d\d)$/.exec(params.get("test") ?? "");
const TEST_MINS = TEST ? Number(TEST[1]) * 60 + Number(TEST[2]) : null;
const TEST_DAY = DAYS[dayParam(params.get("day"))];
const dayText = (d: Day) => `${d.season === "winter" ? "寒假" : ""}${d.kind === "weekend" ? "假日" : "平日"}${d.suspended ? "，春節停駛" : ""}`;
const POS = /^(-?[\d.]+),(-?[\d.]+)$/.exec(params.get("pos") ?? "");
const HISTORY = 60; // 歷史摘要保留幾筆
const RAW_KEEP = 10; // 其中最近幾筆連原始回應一起保留（供下載回放）

const sec = (ms?: number) => (ms == null ? "—" : `${(ms / 1000).toFixed(1)} 秒`);
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
const DIR_ZH: Record<Dir, string> = { up: "去程", down: "返程" };
const busText = (b: { no: string; dir: Dir; stop: string; onStop: boolean }) => `${b.no}路${DIR_ZH[b.dir]}${b.stop}${b.onStop ? "停靠" : "離站"}`;

function Section({ title, hint, open = true, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open}>
      <summary>
        {title}
        {hint && <small>{hint}</small>}
      </summary>
      <div className="body">{children}</div>
    </details>
  );
}

function Copy({ data, label = "複製 JSON" }: { data: unknown; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard?.writeText(JSON.stringify(data, null, 2));
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? "已複製" : label}
    </button>
  );
}

function useClock() {
  const [t, setT] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

/** 輪詢：週期與 live.ts pollLive 相同（從請求開始算、同時一個請求、背景不抓），但可暫停與手動抓 */
function usePoller(computedRef: React.MutableRefObject<ReturnType<typeof today>>) {
  const [hist, setHist] = useState<Snapshot[]>([]);
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState({ busy: false, lastOk: 0, lastErr: 0, err: "", fails: 0, lastStart: 0 });
  const memory = useRef(new Map<string, BusData>());
  const histRef = useRef<Snapshot[]>([]);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const push = (s: Snapshot) => {
    // 只有最近 RAW_KEEP 筆保留原始回應，避免記憶體越吃越多
    const next = [s, ...histRef.current].slice(0, HISTORY).map((x, i) => (i < RAW_KEEP ? x : { ...x, rawGps: [], rawEvents: [], traces: [] }));
    histRef.current = next;
    setHist(next);
  };

  const tick = async (manual = false) => {
    clearTimeout(timer.current);
    if (busy.current || (!manual && (pausedRef.current || document.visibilityState !== "visible"))) return;
    busy.current = true;
    const started = Date.now();
    setState((s) => ({ ...s, busy: true, lastStart: started }));
    const computed = computedRef.current;
    if (TEST_MINS != null) {
      push(mockSnapshot(computed, TEST_MINS, histRef.current[0]));
      setState((s) => ({ ...s, busy: false, lastOk: Date.now(), fails: 0 }));
    } else {
      const stats: LoadStat[] = [];
      try {
        const { gps: fresh, events } = await fetchRaw(AbortSignal.timeout(FETCH_TIMEOUT), stats);
        const now = Date.now();
        const merged = mergeGps(memory.current, fresh);
        const traces = traceAll(merged, new Set(fresh.map((g) => g.BusID)), events, now);
        const fetched = traces.flatMap((t) => (t.keep ? [t.keep] : []));
        push(snapshot({ t: now, mock: false, stats, rawGps: fresh, rawEvents: events, traces, fetched, computed, prev: histRef.current[0] }));
        setState((s) => ({ ...s, busy: false, lastOk: Date.now(), err: "", fails: 0 }));
      } catch (e) {
        setState((s) => ({ ...s, busy: false, lastErr: Date.now(), err: String(e), fails: s.fails + 1 }));
        push(snapshot({ t: Date.now(), mock: false, stats, error: String(e), rawGps: [], rawEvents: [], traces: [], fetched: null, computed, prev: histRef.current[0] }));
      }
    }
    busy.current = false;
    if (!pausedRef.current) timer.current = setTimeout(() => tick(), Math.max(0, POLL_MS - (Date.now() - started)));
  };

  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    tick();
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!paused) tick();
    else clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  return { hist, state, paused, setPaused, fetchNow: () => tick(true) };
}

export function Admin() {
  const clock = useClock();
  const d = new Date(clock);
  const taipei = taipeiClock(clock);
  const day = TEST_MINS != null ? TEST_DAY : taipei.day;
  const mins = TEST_MINS ?? taipei.mins;
  const computed = useMemo(() => today(day, mins), [day, mins]);
  const computedRef = useRef(computed);
  computedRef.current = computed;
  const { hist, state, paused, setPaused, fetchNow } = usePoller(computedRef);
  const snap = hist[0];
  const routes = computed.map(({ r }) => r);

  return (
    <>
      <header>
        <h1>開發用檢視</h1>
        <span className="note">開發用，內容皆為公開資料（臺北市公車開放資料與程式內建班表、站牌），不含任何金鑰或個人資料；定位只在這台裝置計算，不上傳。</span>
        <span className="mono">
          {TEST_MINS != null ? `測試時間 ${fmt(TEST_MINS)}（${dayText(TEST_DAY)}，模擬資料）` : `現在 ${d.toLocaleTimeString("zh-TW", { hour12: false })}（${dayText(day)}）`}
        </span>
      </header>
      <main>
        <Fetching state={state} paused={paused} setPaused={setPaused} fetchNow={fetchNow} snap={snap} clock={clock} />
        {snap && !snap.mock && <Raw snap={snap} clock={clock} />}
        {snap && !snap.mock && <Pipeline snap={snap} />}
        {snap && <Model snap={snap} routes={routes} />}
        {snap && <Screen snap={snap} routes={routes} />}
        <StopTable />
        <Schedule computed={computed} mins={mins} day={day} />
        <Geo />
        <Constants />
        <History hist={hist} />
      </main>
    </>
  );
}

// ── 1. 即時抓取狀態 ──
function Fetching({ state, paused, setPaused, fetchNow, snap, clock }: { state: { busy: boolean; lastOk: number; lastErr: number; err: string; fails: number; lastStart: number }; paused: boolean; setPaused: (v: boolean) => void; fetchNow: () => void; snap?: Snapshot; clock: number }) {
  const stale = state.lastOk && clock - state.lastOk;
  const keeping = state.fails > 0 && stale !== 0 && stale <= KEEP_ON_ERROR;
  return (
    <Section title="1. 即時抓取狀態" hint="節奏與正式頁 useLive 相同；這一頁自己抓一份，不影響正式頁">
      <div className="row">
        <button onClick={fetchNow} disabled={state.busy}>{state.busy ? "抓取中…" : "立即抓取"}</button>
        <button onClick={() => setPaused(!paused)}>{paused ? "繼續輪詢" : "暫停輪詢"}</button>
        {TEST_MINS != null && <span className="warn">測試模式：位置是 mockLive 模擬資料，不抓公開資料</span>}
      </div>
      <div className="kv mono">
        <span>輪詢週期</span><span>{POLL_MS / 1000} 秒（從請求開始算）{paused && <b className="warn">　已暫停</b>}</span>
        <span>頁面在前景</span><span>{document.visibilityState === "visible" ? "是" : "否（背景不抓）"}</span>
        <span>最近一次成功</span><span>{state.lastOk ? `${new Date(state.lastOk).toLocaleTimeString("zh-TW", { hour12: false })}（${sec(clock - state.lastOk)}前）` : "—"}</span>
        <span>最近一次失敗</span><span className={state.lastErr ? "bad" : ""}>{state.lastErr ? `${new Date(state.lastErr).toLocaleTimeString("zh-TW", { hour12: false })}：${state.err}` : "—"}</span>
        <span>連續失敗</span><span className={state.fails ? "bad" : ""}>{state.fails} 次</span>
        <span>沿用舊資料</span><span>{keeping ? <b className="warn">是（失敗 {sec(stale)}，{KEEP_ON_ERROR / 1000} 秒內沿用）</b> : state.fails ? <b className="bad">否：失敗超過 {KEEP_ON_ERROR / 1000} 秒，正式頁會清掉即時資料</b> : "否（資料是最新的）"}</span>
        <span>資料來源</span><span>{BASE}GetBusData.gz、GetBusEvent.gz</span>
      </div>
      {snap && snap.stats.length > 0 && (
        <>
          <h3>這一輪的兩支 API</h3>
          <table>
            <thead><tr><th>API</th><th>HTTP</th><th>gzip 大小</th><th>JSON 大小</th><th>筆數</th><th>下載</th><th>解壓</th><th>解析</th></tr></thead>
            <tbody>
              {snap.stats.map((s) => (
                <tr key={s.name}><td>{s.name}</td><td className={s.status === 200 ? "ok" : "bad"}>{s.status}</td><td>{kb(s.gzBytes)}</td><td>{kb(s.jsonBytes)}</td><td>{s.rows}</td><td>{s.fetchMs.toFixed(0)} ms</td><td>{s.unzipMs.toFixed(0)} ms</td><td>{s.parseMs.toFixed(0)} ms</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Section>
  );
}

// ── 2. 原始資料 ──
function Raw({ snap, clock }: { snap: Snapshot; clock: number }) {
  const [q, setQ] = useState("");
  const [campus, setCampus] = useState(true);
  const ids = new Set(snap.traces.filter((t) => t.campus).map((t) => t.busId));
  const pick = <T extends { BusID: string }>(rows: T[]) => rows.filter((r) => (!campus || ids.has(r.BusID)) && (!q || JSON.stringify(r).includes(q)));
  const gps = pick(snap.rawGps);
  const ev = pick(snap.rawEvents);
  const age = (t: string) => `${((clock - new Date(t.replace(" ", "T") + "+08:00").getTime()) / 1000).toFixed(0)}s`;
  const cols = (rows: Record<string, unknown>[]) => [...new Set(rows.slice(0, 50).flatMap((r) => Object.keys(r)))];
  const Table = ({ rows }: { rows: Record<string, unknown>[] }) => {
    const c = cols(rows);
    return (
      <table>
        <thead><tr><th>資料年齡</th>{c.map((k) => <th key={k}>{k}</th>)}</tr></thead>
        <tbody>{rows.slice(0, 300).map((r, i) => <tr key={i}><td>{age(String(r.DataTime))}</td>{c.map((k) => <td key={k}>{String(r[k] ?? "")}</td>)}</tr>)}</tbody>
      </table>
    );
  };
  return (
    <Section title="2. 原始資料" hint={`GetBusData ${snap.rawGps.length} 筆、GetBusEvent ${snap.rawEvents.length} 筆（全臺北市公車）`}>
      <div className="row">
        <input placeholder="搜尋（BusID、站牌 ID、任何欄位）" value={q} onChange={(e) => setQ(e.target.value)} />
        <label><input type="checkbox" checked={campus} onChange={(e) => setCampus(e.target.checked)} /> 只看曾在政大站牌出現的車（{ids.size} 台）</label>
        <Copy data={{ GetBusData: gps, GetBusEvent: ev }} label="複製篩選後的 JSON" />
      </div>
      <h3>GetBusData（GPS）{gps.length} 筆{gps.length > 300 && "，只列前 300"}</h3>
      <Table rows={gps} />
      <h3>GetBusEvent（停靠站事件）{ev.length} 筆{ev.length > 300 && "，只列前 300"}</h3>
      <Table rows={ev} />
    </Section>
  );
}

// ── 3. 篩選管線 ──
function Pipeline({ snap }: { snap: Snapshot }) {
  const [show, setShow] = useState<"campus" | "kept" | "all">("campus");
  const rows = snap.traces.filter((t) => (show === "kept" ? t.keep : show === "campus" ? t.campus || t.stop : true));
  const reasons = new Map<string, number>();
  for (const t of snap.traces) if (t.why) reasons.set(t.why, (reasons.get(t.why) ?? 0) + 1);
  const Cell = ({ ok, children }: { ok?: boolean; children: ReactNode }) => <td className={ok === undefined ? "mute" : ok ? "ok" : "bad"}>{children}</td>;
  return (
    <Section title="3. 篩選管線" hint="每台車依序檢查（live.ts judge，和正式頁同一段），第一個不通過的就是丟掉的原因">
      <div className="row">
        {(["campus", "kept", "all"] as const).map((k) => (
          <label key={k}><input type="radio" checked={show === k} onChange={() => setShow(k)} /> {{ campus: "政大相關", kept: "只看保留", all: "全部" }[k]}</label>
        ))}
        <Copy data={rows} />
      </div>
      <p className="mono mute">保留 {snap.traces.filter((t) => t.keep).length} 台；丟掉：{[...reasons].map(([k, n]) => `${k} ${n}`).join("、")}</p>
      <table>
        <thead><tr><th>BusID</th><th>BusStatus</th><th>DutyStatus</th><th>GPS 年齡</th><th>StopID</th><th>CarOnStop</th><th>事件年齡</th><th>對照表</th><th>結果</th></tr></thead>
        <tbody>
          {rows.slice(0, 400).map((t: Trace) => (
            <tr key={t.busId} className={t.keep ? "hl" : ""}>
              <td>{t.busId}{t.gpsFromMemory && <span className="warn"> ↺上一輪GPS</span>}</td>
              <Cell ok={t.gps ? t.gps.BusStatus !== "99" : undefined}>{t.gps?.BusStatus ?? "—"}</Cell>
              <Cell ok={t.gps ? !(t.gps.DutyStatus === "2" && t.stop?.dir === "up") : undefined}>{t.gps?.DutyStatus ?? "—"}</Cell>
              <Cell ok={t.gpsAge != null ? t.gpsAge < GPS_MAX_AGE : undefined}>{sec(t.gpsAge)}</Cell>
              <td>{t.event?.StopID ?? "—"}</td>
              <td>{t.event?.CarOnStop ?? "—"}</td>
              <Cell ok={t.event ? t.event.CarOnStop === "1" || (t.eventAge ?? Infinity) < MOVING_MAX_AGE : undefined}>{sec(t.eventAge)}</Cell>
              <Cell ok={t.event ? !!t.stop : undefined}>{t.stop ? `${t.stop.no}路${DIR_ZH[t.stop.dir]}${t.stop.name}` : t.event ? "不在表內" : "—"}</Cell>
              <td className={t.keep ? "ok" : "bad"}>{t.keep ? `保留 → ${busText(t.keep)}` : `丟掉：${t.why}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

// ── 4. 車輛模型 ──
function Model({ snap, routes }: { snap: Snapshot; routes: Route[] }) {
  return (
    <Section title="4. 整理後的車輛位置（vehicles.ts）" hint="路線視為一圈（去程＋返程，折返站只算一次）；每台車先放到圈上，再投影到兩個方向">
      <div className="row"><Copy data={{ fetched: snap.fetched, parked: snap.parked, vehicles: snap.vehicles }} /></div>
      <table>
        <thead><tr><th>來源</th><th>原始位置</th><th>圈上位置 p（折返站 T）</th><th>畫在</th><th>說明</th></tr></thead>
        <tbody>
          {[...snap.fetched.map((b) => ({ b, src: snap.mock ? "模擬" : "即時資料" })), ...snap.parked.map((b) => ({ b, src: "預設停靠" }))].map(({ b, src }, i) => {
            const r = routes.find((x) => x.no === b.no);
            const p = r && placeOf(r, b);
            return (
              <tr key={i}>
                <td>{src}</td><td>{busText(b)}</td>
                <td>{p?.pos ? `p=${p.pos.p}（T=${r!.stops.length - 1}）${p.pos.onStop ? "停" : "離"}` : "—"}</td>
                <td>{p?.dirs ?? "不畫"}</td>
                <td className={p?.note?.startsWith("推定") ? "warn" : ""}>{src === "預設停靠" ? "發車前 3 分鐘內，預設車已停在行政大樓" : p?.note}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3>各路線結果與前後兩筆資料配對（track.ts trackCars：用車號認同一台車）</h3>
      <table>
        <thead><tr><th>路線</th><th>台數</th><th>預設方向</th><th>方向</th><th>位置（行駛中：GPS 走到兩站之間的幾成）</th><th>配對</th></tr></thead>
        <tbody>
          {routes.flatMap((r) =>
            DIRS.map((d) => {
              const v = snap.vehicles[r.no];
              const m = snap.matching[`${r.no}-${d}`];
              const list = stopsOf(r, d);
              return (
                <tr key={r.no + d}>
                  <td>{r.no} 路</td><td>{d === "up" ? v.count : ""}</td><td>{d === "up" ? DIR_ZH[v.dir] : ""}</td><td>{DIR_ZH[d]}</td>
                  <td>{v.spots[d].map((s) => `${list[s.at]}${s.onStop ? "停" : `→${s.f === undefined ? "（沒有座標）" : ` ${Math.round(s.f * 100)}%`}`}`).join("、") || "—"}</td>
                  <td>
                    {[...m.cur.map((c) => `${c.id}#${c.key} ${list[c.at]}${c.onStop ? "停" : "→"}${c.enter ? (c.enter === "start" ? "（從起站開進來）" : "（原地出現）") : ""}`), ...m.gone.map((g) => `${g.id}#${g.key} ${list[g.at]}${g.exit === "end" ? "（從終點開出去）" : "（訊號中斷，原地淡出）"}`)].join("；") || "—"}
                  </td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
    </Section>
  );
}

// ── 5. 畫面標示 ──
function Screen({ snap, routes }: { snap: Snapshot; routes: Route[] }) {
  return (
    <Section title="5. 畫面標示結果" hint="和首頁路線圖、路線頁同一組函式（marksOf、groupSpots、mergedStops）">
      <div className="kv mono">
        <span>首頁方向切換器小綠點</span><span>去程 {busyDirs(Object.values(snap.vehicles)).up ? "●有車" : "○"}　返程 {busyDirs(Object.values(snap.vehicles)).down ? "●有車" : "○"}（選中的那一邊不顯示）</span>
        <span>首頁路線摘要</span><span>{routes.map((r) => `${r.no} 路 ${snap.vehicles[r.no].count} 台行駛中`).join("、")}</span>
      </div>
      {DIRS.map((d) => {
        const cols = screenOf(snap.vehicles, routes, d);
        const bad = cols.flatMap((c) => c.mismatch.map((s) => `${c.r.no}路${s}`));
        return (
          <div key={d}>
            <h3>
              {DIR_ZH[d]}　首頁與路線頁一致性：{bad.length ? <span className="bad">✗ {bad.join("、")}</span> : <span className="ok">✓ 每條路線每一站相同</span>}
            </h3>
            <table>
              <thead><tr><th>站（首頁合併順序）</th>{cols.map((c) => <th key={c.r.no}>{c.r.no} 路</th>)}</tr></thead>
              <tbody>
                {cols[0]?.stations.map((s) => (
                  <tr key={s}>
                    <td>{s}</td>
                    {cols.map((c) => {
                      const k = c.list.indexOf(s);
                      if (k < 0) return <td key={c.r.no} className="mute">不停</td>;
                      const m = c.marks[k];
                      const g = c.groups.filter((x) => x.at === k);
                      return (
                        <td key={c.r.no} className={m === "stop" ? "ok" : m === "soon" ? "warn" : ""}>
                          {m ? MARK_TEXT[m] : "·"}
                          {g.map((x) => (x.onStop ? ` ●${x.count > 1 ? `×${x.count}` : ""}` : ` 綠線→${c.list[k + 1] ?? ""}${x.count > 1 ? `×${x.count}` : ""}`)).join("")}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mono mute">路線頁方向切換器小綠點（另一個方向）：{routes.map((r) => `${r.no} 路 ${busyDirs([snap.vehicles[r.no]])[d === "up" ? "down" : "up"] ? "●" : "○"}`).join("　")}</p>
          </div>
        );
      })}
    </Section>
  );
}

// ── 6. 站牌對照表 ──
function StopTable() {
  const all = [...BUS_DATA.weekday, ...BUS_DATA.weekend];
  const byRoute = new Map<string, Route>(all.map((r) => [r.no, r]));
  const rows = [...STOP].map(([id, s]) => {
    const r = byRoute.get(s.no);
    const ok = !!r && stopsOf(r, s.dir).includes(s.name);
    return { id, ...s, ok };
  });
  const issues: string[] = [];
  for (const r of byRoute.values())
    for (const d of DIRS) {
      for (const name of stopsOf(r, d)) {
        const ids = rows.filter((x) => x.no === r.no && x.dir === d && x.name === name);
        if (!ids.length) issues.push(`${r.no} 路${DIR_ZH[d]}「${name}」沒有站牌 ID${name === r.turn && d === "down" ? "（折返站：靠去程站牌推定，見第 4 區）" : ""}`);
        if (ids.length > 1) issues.push(`${r.no} 路${DIR_ZH[d]}「${name}」有 ${ids.length} 個站牌 ID：${ids.map((x) => x.id).join("、")}（都視為同一站）`);
      }
    }
  for (const x of rows) if (!x.ok) issues.push(`站牌 ${x.id}（${x.no} 路${DIR_ZH[x.dir]}${x.name}）不在 data.ts 路線裡`);
  return (
    <Section title="6. 站牌對照表（live.ts STOP）" hint={`${rows.length} 個站牌 ID`} open={false}>
      <h3>檢查結果</h3>
      <ul className="mono">{issues.map((s) => <li key={s} className={s.includes("不在") ? "bad" : "warn"}>{s}</li>)}</ul>
      <div className="row"><Copy data={rows} /></div>
      <table>
        <thead><tr><th>站牌 ID</th><th>路線</th><th>方向</th><th>站名</th><th>在 data.ts 路線裡</th></tr></thead>
        <tbody>{rows.map((x) => <tr key={x.id}><td>{x.id}</td><td>{x.no}</td><td>{DIR_ZH[x.dir]}</td><td>{x.name}</td><td className={x.ok ? "ok" : "bad"}>{x.ok ? "✓" : "✗"}</td></tr>)}</tbody>
      </table>
    </Section>
  );
}

// ── 7. 班表與營運判斷 ──
function Schedule({ computed, mins, day }: { computed: ReturnType<typeof today>; mins: number; day: Day }) {
  return (
    <Section title="7. 班表與營運判斷（logic.ts compute → model.ts routeStatus）" hint="?test=HH:MM（加 &day= 指定日別，名稱見 logic.ts DAYS）可模擬時間" open={false}>
      <p className="mono">現在 {fmt(mins)}（{mins} 分）・{dayText(day)}（臺北時間；國定假日表到 {HOLIDAYS_UNTIL}）・今天的路線：{computed.map(({ r }) => `${r.no} 路`).join("、")}</p>
      <table>
        <thead><tr><th>路線</th><th>類型</th><th>首班／末班</th><th>下一班（發車後 {GRACE_MINS} 分鐘內仍算）</th><th>diff</th><th>isClosed</th><th>抓即時</th><th>排隊</th><th>routeStatus</th></tr></thead>
        <tbody>
          {computed.map(({ r, c }) => {
            const st = routeStatus(r, c, mins);
            return (
              <tr key={r.id}>
                <td>{r.no} 路</td>
                <td>{r.isDemand ? `機動發車（${INFO[0].hours.join("–")}）` : `班表 ${r.times?.length} 班`}</td>
                <td>{serviceHours(r).map(fmt).join("／")}</td>
                <td>{c.bus ?? "—"}{c.later.length > 0 && <span className="mute">（再來 {c.later.join("、")}）</span>}</td>
                <td>{r.isDemand ? "—" : `${c.diff} 分`}</td>
                <td className={c.isClosed ? "bad" : "ok"}>{String(c.isClosed)}</td>
                <td className={liveWindow(r, mins) ? "ok" : "mute"}>{serviceHours(r).map((t, i) => fmt(t + (i ? LIVE_TAIL : -LIVE_LEAD))).join("–")}</td>
                <td>{c.queue}</td>
                <td>{st.long}（short {st.short}，running {String(st.running)}）</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3>排隊側規則（logic.ts）</h3>
      <p className="mono">1 路與假日：左側隊伍。平日 2、3 路：{fmt(QUEUE_SWITCH)}以前右側；之後 3 路左側、2 路右側。</p>
      <h3>班表</h3>
      {computed.filter(({ r }) => r.times).map(({ r, c }) => (
        <p key={r.id} className="mono">
          {r.no} 路：{r.times!.map((t) => <span key={t} className={t === c.bus ? "ok" : isPast(toMins(t), mins) ? "mute" : ""}>{t === c.bus ? `[${t}]` : t} </span>)}
        </p>
      ))}
    </Section>
  );
}

// ── 8. 定位 ──
function Geo() {
  const [pos, setPos] = useState<[number, number] | null>(POS ? [Number(POS[1]), Number(POS[2])] : null);
  const [state, setState] = useState(POS ? "使用 ?pos= 指定的座標" : "尚未定位");
  const [perm, setPerm] = useState("—");
  useEffect(() => {
    navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((p) => setPerm(p.state)).catch(() => setPerm("瀏覽器不支援查詢"));
  }, []);
  const near150 = pos && nearestStop(pos, NEAR_METERS);
  const near300 = pos && nearestStop(pos, MARK_METERS);
  const list = pos ? Object.entries(STOP_COORDS).map(([n, c]) => [n, meters(pos, c)] as const).sort((a, b) => a[1] - b[1]) : [];
  return (
    <Section title="8. 定位（geo.ts）" hint="座標只在這台裝置計算，不上傳、不儲存" open={false}>
      <div className="row">
        <button onClick={async () => { setState("定位中…"); const p = await locateOnce(); setPos(p); setState(p ? "取得目前位置" : "失敗（拒絕、不支援或 5 秒逾時）"); }}>取得我的位置</button>
        <span className="mute">或在網址加 ?pos=緯度,經度 模擬</span>
      </div>
      <div className="kv mono">
        <span>權限</span><span>{perm}</span>
        <span>正式頁的定位偏好（sbp.geo）</span><span>{getGeoPref() ?? "還沒問過"}</span>
        <span>狀態</span><span>{state}</span>
        <span>座標</span><span>{pos ? pos.map((x) => x.toFixed(6)).join(", ") : "—"}</span>
        <span>路線圖標「離你最近的站」（≤ {MARK_METERS} 公尺）</span><span>{pos ? near300 ?? "超過門檻，不標" : "—"}</span>
        <span>自動選方向（≤ {NEAR_METERS} 公尺）</span><span>{pos ? (near150 ? `${near150} → ${DIR_ZH[dirForStop(near150)]}` : "超過門檻 → 預設去程") : "—"}</span>
        <span>自動方向規則</span><span>{DOWN_STOPS.join("、")} → 返程；其他 → 去程；只在打開首頁的第一次定位決定</span>
      </div>
      {list.length > 0 && (
        <table>
          <thead><tr><th>站</th><th>距離</th><th>座標</th></tr></thead>
          <tbody>{list.map(([n, m]) => <tr key={n} className={n === near300 ? "hl" : ""}><td>{n}</td><td>{m.toFixed(0)} 公尺</td><td>{STOP_COORDS[n].join(", ")}</td></tr>)}</tbody>
        </table>
      )}
    </Section>
  );
}

// ── 9. 常數與時效 ──
function Constants() {
  const rows = locateConstants();
  return (
    <Section title="9. 常數與時效" hint="行號是建置時從原始碼讀出來的，程式改了會跟著變" open={false}>
      <div className="row"><Copy data={rows} /></div>
      <table>
        <thead><tr><th>用途</th><th>出處</th><th>程式</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.file + r.line + r.label}><td>{r.label}</td><td>{r.file}:{r.line}</td><td>{r.code}</td></tr>)}</tbody>
      </table>
    </Section>
  );
}

// ── 10. 歷史紀錄 ──
function History({ hist }: { hist: Snapshot[] }) {
  const key = (b: { no: string; dir: Dir; stop: string; onStop: boolean }) => busText(b);
  const download = () => {
    // 格式和回放工具相同：每筆 { t, gps, events }，另附當時的整理結果
    const data = hist.map((s) => ({ t: new Date(s.t).toISOString(), mock: s.mock, error: s.error, stats: s.stats, gps: s.rawGps, events: s.rawEvents, fetched: s.fetched, parked: s.parked, vehicles: s.vehicles }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    a.download = `sbp-live-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    a.click();
  };
  return (
    <Section title="10. 歷史紀錄" hint={`最近 ${HISTORY} 輪摘要；最近 ${RAW_KEEP} 輪含原始回應`}>
      <div className="row"><button onClick={download} disabled={!hist.length}>下載 JSON 快照（含原始回應與時間）</button></div>
      <table>
        <thead><tr><th>時間</th><th>車數</th><th>位置</th><th>和前一輪比</th></tr></thead>
        <tbody>
          {hist.map((s, i) => {
            const now = new Set((s.buses ?? []).map(key));
            const before = new Set((hist[i + 1]?.buses ?? []).map(key));
            const add = [...now].filter((x) => !before.has(x));
            const gone = [...before].filter((x) => !now.has(x));
            return (
              <tr key={s.t}>
                <td>{new Date(s.t).toLocaleTimeString("zh-TW", { hour12: false })}{s.error && <span className="bad"> 失敗</span>}</td>
                <td>{s.buses?.length ?? 0}</td>
                <td>{[...now].join("、") || "—"}</td>
                <td>{hist[i + 1] ? [...add.map((x) => `+${x}`), ...gone.map((x) => `−${x}`)].join("　") || "沒有變化" : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}
