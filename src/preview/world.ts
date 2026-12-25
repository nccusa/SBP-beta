// 動畫測試頁的「假世界」：正式頁的程式一行都不改，只把它讀的外部東西換掉——時間、即時資料、定位、儲存空間、網址紀錄、動畫速度。
// 一定要比 App 先載入（phone.tsx 的第一個 import），React 和正式頁才會拿到換過的版本。
import type { Dir } from "@/data";
import type { LatLon } from "@/geo";
import { STOP } from "@/stops";

export type Bus = { id: string; no: string; dir: Dir; stop: string; onStop: boolean };

const LIVE = "https://tcgbusfs.blob.core.windows.net/blobbus/"; // 同 live.ts 的 BASE；不從那裡拿，免得它比這個檔先執行
const START = Date.parse("2026-12-22T14:02:00+08:00"); // 平日，離下一班還有幾分鐘，不會有推定停在起站的車

const real = {
  Date,
  now: performance.now.bind(performance),
  raf: window.requestAnimationFrame.bind(window),
  setTimeout: window.setTimeout.bind(window),
  setInterval: window.setInterval.bind(window),
  fetch: window.fetch.bind(window),
  animate: Element.prototype.animate,
  replaceState: history.replaceState.bind(history),
};
export const realTimeout = real.setTimeout;
export const nextFrame = () => new Promise<void>((r) => real.raf(() => r()));

// ── 時間 ──
let clock = START;
let clockAt = real.now();
const today = () => clock + (real.now() - clockAt);
window.Date = class extends real.Date {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(today());
  }
  static now() {
    return today();
  }
} as DateConstructor;

/** 時間往前跳；正式頁在回到前景時會對時、重抓資料、重查位置，借用同一個事件 */
export function advance(sec: number) {
  clock += sec * 1000;
  document.dispatchEvent(new Event("visibilitychange"));
}

// ── 動畫速度：影格時間、計時器、CSS 與 WAAPI 一起放慢 ──
let rate = 1;
let v0 = real.now();
let r0 = v0;
const virtual = (t: number) => v0 + (t - r0) * rate;
performance.now = () => virtual(real.now());
window.requestAnimationFrame = (f) => real.raf((t) => f(virtual(t)));
window.setTimeout = ((f: TimerHandler, ms = 0, ...a: unknown[]) => real.setTimeout(f, ms / rate, ...a)) as typeof window.setTimeout;
window.setInterval = ((f: TimerHandler, ms = 0, ...a: unknown[]) => real.setInterval(f, ms / rate, ...a)) as typeof window.setInterval;
Element.prototype.animate = function (...a) {
  const x = real.animate.apply(this, a);
  x.playbackRate = rate;
  return x;
};
/** CSS 的動畫、過渡沒有統一的入口，每一格把新出現的調成同一個速度 */
function pace() {
  if (rate === 1) return;
  for (const a of document.getAnimations()) if (a.playbackRate !== rate) a.playbackRate = rate;
  real.raf(pace);
}
export function setRate(r: number) {
  const t = real.now();
  v0 = virtual(t);
  r0 = t;
  const idle = rate === 1;
  rate = r;
  for (const a of document.getAnimations()) a.playbackRate = r;
  if (idle) pace();
}
/** 還在播的全部直接到終點（擺好起始畫面時用） */
export function finishAll() {
  for (const a of document.getAnimations()) {
    try {
      a.finish();
    } catch {
      a.cancel(); // 無限循環的不能 finish
    }
  }
}

// ── 即時資料：照公開資料的格式回，走正式頁完整的解壓、篩選、認車 ──
type Shown = Bus & { since: string };
let buses: Shown[] = [];
let served = 0;
const stamp = () => new real.Date(today() + 8 * 3600_000).toISOString().slice(0, 19).replace("T", " ");
function stopId(b: Bus) {
  const find = (dir: Dir) => [...STOP].find(([, s]) => s.no === b.no && s.dir === dir && s.name === b.stop)?.[0];
  const id = find(b.dir) ?? find("up"); // 折返站只有去程的站牌編號，和真實資料一樣
  if (id === undefined) throw new Error(`${b.no} 路沒有「${b.stop}」`);
  return String(id);
}
/** 換一批車的位置，並讓正式頁立刻重抓（平常是每 5 秒） */
export function setBuses(next: Bus[], refetch = true) {
  const old = new Map(buses.map((b) => [b.id, b]));
  buses = next.map((b) => {
    const p = old.get(b.id);
    return { ...b, since: p && p.stop === b.stop && p.onStop === b.onStop ? p.since : stamp() };
  });
  if (refetch) dispatchEvent(new Event("online"));
}
export const servedCount = () => served;
/** 抓不到即時資料（斷線）；再改回來時立刻重抓 */
let down = false;
export function setDown(on: boolean) {
  down = on;
  dispatchEvent(new Event("online"));
}
window.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith(LIVE)) return real.fetch(input, init);
  if (down) {
    served++;
    throw new TypeError("斷線");
  }
  const rows = url.includes("GetBusData")
    ? buses.map((b) => ({ BusID: b.id, DutyStatus: "1", BusStatus: "0", DataTime: stamp() }))
    : buses.map((b) => ({ BusID: b.id, StopID: stopId(b), CarOnStop: b.onStop ? "1" : "0", DataTime: b.since }));
  const gz = new Blob([JSON.stringify({ BusInfo: rows })]).stream().pipeThrough(new CompressionStream("gzip"));
  const body = await new Response(gz).arrayBuffer();
  served++;
  return new Response(body);
};

// ── 儲存空間：不碰這個網站真正存的設定 ──
function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { value: memory(), configurable: true });
localStorage.setItem("sbp.onboarded", "1");

// ── 定位 ──
let place: { pos: LatLon | null; delay: number } = { pos: null, delay: 0 };
export function setPlace(pos: LatLon | null, delay = 0) {
  place = { pos, delay };
}
Object.defineProperty(navigator, "geolocation", {
  configurable: true,
  value: {
    getCurrentPosition(ok: PositionCallback, fail?: PositionErrorCallback) {
      const { pos, delay } = place;
      setTimeout(() => {
        if (pos) ok({ coords: { latitude: pos[0], longitude: pos[1], accuracy: 10 } } as GeolocationPosition);
        else fail?.({ code: 2 } as GeolocationPositionError);
      }, delay);
    },
  },
});

// ── 網址紀錄：手機裡換頁不寫進瀏覽器的上一頁（兩支手機會互相搶） ──
let trail: { hash: string; state: unknown }[] = [];
const go = ({ hash, state }: (typeof trail)[number]) => {
  real.replaceState(state, "", hash ? `#${hash}` : location.pathname + location.search);
  dispatchEvent(new HashChangeEvent("hashchange"));
};
history.back = () => go(trail.pop() ?? { hash: "", state: null });
history.pushState = history.replaceState;
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]');
  if (!a) return;
  e.preventDefault();
  trail.push({ hash: location.hash.slice(1), state: history.state });
  go({ hash: a.hash.slice(1), state: null });
});

/** 每一段開始前回到同一個起點 */
export function resetWorld(o: { hash?: string; buses?: Bus[]; geo?: boolean; pos?: LatLon | null; delay?: number; down?: boolean }) {
  clock = START;
  down = !!o.down;
  clockAt = real.now();
  buses = [];
  setBuses(o.buses ?? [], false);
  localStorage.clear();
  localStorage.setItem("sbp.onboarded", "1");
  localStorage.setItem("sbp.geo", o.geo ? "on" : "off");
  setPlace(o.pos ?? null, o.delay);
  trail = [];
  real.replaceState(null, "", o.hash ? `#${o.hash}` : location.pathname + location.search);
}
