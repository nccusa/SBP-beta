import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUS_DATA, type Dir } from "./data";
import { STOP, mergeGps, mockLive, parseLive, pollLive, POLL_MS, type Live, type BusData, type BusEvent, type LiveBus } from "./live";
import { buildVehicles, busyDirs, parkedBuses, routeVehicles, withParked } from "./components/bus/vehicles";
import { DAYS, compute, toMins } from "./logic";
import { groupSpots, marksOf } from "./components/bus/realtime";

const NOW = Date.parse("2026-12-11T10:00:00+08:00");
const ago = (s: number) => new Date(NOW - s * 1000 + 8 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const idOf = (no: string, dir: Dir, name: string) => String([...STOP].find(([, s]) => s.no === no && s.dir === dir && s.name === name)![0]);
const gps = (o: Partial<BusData> = {}): BusData => ({ BusID: "A", DutyStatus: "1", BusStatus: "0", DataTime: ago(10), ...o });
const ev = (stop: string, o: Partial<BusEvent> = {}): BusEvent => ({ BusID: "A", StopID: stop, CarOnStop: "1", DataTime: ago(20), ...o });
const parse = (g: BusData, e: BusEvent) => parseLive([g], [e], NOW);
const [, r2, r3] = BUS_DATA.weekday;

it("站牌對照表的站名都在 data.ts 的路線裡", () => {
  const all = [...BUS_DATA.weekday, ...BUS_DATA.weekend];
  for (const [id, s] of STOP) expect(all.some((r) => r.no === s.no && (s.dir === "up" ? r.stops : r.down).includes(s.name)), `${id} ${s.name}`).toBe(true);
});

describe("每台車的篩選", () => {
  const up = idOf("3", "up", "百年樓");
  const down = idOf("3", "down", "百年樓");
  it("保留正常的車", () => expect(parse(gps(), ev(up))).toEqual([{ id: "A", no: "3", dir: "up", stop: "百年樓", onStop: true, pos: undefined, since: ago(20) }]));
  it("丟掉非營運、離線、其他路線", () => {
    expect(parse(gps({ BusStatus: "99" }), ev(up))).toEqual([]);
    expect(parse(gps({ DataTime: ago(181) }), ev(up))).toEqual([]);
    expect(parse(gps(), ev("1"))).toEqual([]);
  });
  it("停靠不設期限，離站 10 分鐘過期", () => {
    expect(parse(gps(), ev(up, { DataTime: ago(3600) }))).toHaveLength(1);
    expect(parse(gps(), ev(up, { CarOnStop: "0", DataTime: ago(599) }))).toHaveLength(1);
    expect(parse(gps(), ev(up, { CarOnStop: "0", DataTime: ago(601) }))).toEqual([]);
  });
  it("收班車：返程畫完、去程不畫（末班車會遇到）", () => {
    expect(parse(gps({ DutyStatus: "2" }), ev(down))).toHaveLength(1);
    expect(parse(gps({ DutyStatus: "2" }), ev(up))).toEqual([]);
  });
  it("GPS 漏列時沿用上一輪", () => {
    const memory = new Map<string, BusData>();
    mergeGps(memory, [gps()]);
    expect(mergeGps(memory, [])).toHaveLength(1);
  });
});

describe("車輛模型", () => {
  const bus = (dir: Dir, stop: string, onStop: boolean): LiveBus => ({ id: "A", no: "3", dir, stop, onStop });
  it("停在折返站：兩個方向都畫，只算一台", () => {
    const v = routeVehicles(r3, [bus("up", r3.turn, true)]);
    expect(v.spots).toEqual({ up: [{ id: "A", at: r3.stops.length - 1, onStop: true }], down: [{ id: "A", at: 0, onStop: true }] });
    expect(v.count).toBe(1);
  });
  it("離開折返站：只在返程，預設看返程", () => {
    const v = routeVehicles(r3, [bus("up", r3.turn, false)]);
    expect(v.spots).toEqual({ up: [], down: [{ id: "A", at: 0, onStop: false }] });
    expect(v.dir).toBe("down");
  });
  it("切換器的點：停在折返站時不亮，離開後由返程接手", () => {
    expect(busyDirs([routeVehicles(r3, [bus("up", r3.turn, true)])])).toEqual({ up: false, down: false });
    expect(busyDirs([routeVehicles(r3, [bus("up", r3.turn, false)])])).toEqual({ up: false, down: true });
  });
  it("離開返程終點不畫", () => expect(routeVehicles(r3, [bus("down", "行政大樓", false)]).count).toBe(0));
  it("推定停在起站的車會畫，但不算行駛中", () => {
    const now = toMins("10:18");
    const computed = [{ r: r2, c: compute(r2, DAYS.weekday, now) }];
    const v = buildVehicles([r2], withParked(computed, []))["2"];
    expect(v.spots.up).toEqual([{ id: "parked-2", at: 0, onStop: true, presumed: true }]);
    expect(v.count).toBe(0);
    expect(parkedBuses(computed, [{ id: "A", no: "2", dir: "up", stop: "行政大樓", onStop: true }])).toEqual([]);
  });
  it("模擬資料每一分鐘都畫得出來", () => {
    for (let t = 0; t < 60; t++) for (const b of mockLive([r3], t)) expect(STOP.size && routeVehicles(r3, [b]).count).toBe(1);
  });
});

it("站點標示（三態）：停在 A → A 停靠中、B 將進站；離開 B → C 將進站", () => {
  expect(marksOf(5, [{ at: 0, onStop: true }])).toEqual(["stop", "soon"]);
  expect(marksOf(5, [{ at: 0, onStop: true }, { at: 1, onStop: false }])).toEqual(["stop", "soon", "soon"]);
  expect(groupSpots([{ at: 1, onStop: true }, { at: 1, onStop: true }])).toEqual([{ at: 1, onStop: true, count: 2 }]);
});

it("兩站之間的位置來自 GPS，沿真實行車紀錄只增不減", () => {
  // 2026-12-12 3 路 17:20 班次，行政大樓 → 百年樓 的車機回報
  const track: [number, number][] = [[24.98539, 121.57527], [24.984645, 121.574785], [24.983652, 121.574242]];
  const f = track.map((pos) => routeVehicles(r3, [{ id: "A", no: "3", dir: "up", stop: "行政大樓", onStop: false, pos }]).spots.up[0].f!);
  expect(f[0]).toBeGreaterThan(0.1);
  expect(f[1]).toBeGreaterThan(f[0]);
  expect(f[2]).toBeGreaterThan(f[1]);
  expect(f[2]).toBeLessThan(0.9);
});

describe("輪詢", () => {
  let doc: EventTarget & { visibilityState: string };
  let got: Live[];
  let signals: AbortSignal[];
  let reply: (n: number) => Promise<LiveBus[]>;
  let stop = () => {};
  const show = (v: "visible" | "hidden") => {
    doc.visibilityState = v;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  const start = () => {
    stop = pollLive(
      (l) => got.push(l),
      (_m, signal) => {
        signals.push(signal!);
        const n = signals.length;
        return Promise.race([reply(n), new Promise<never>((_, no) => signal!.addEventListener("abort", () => no(new Error("abort"))))]);
      },
    );
  };
  beforeEach(() => {
    vi.useFakeTimers();
    doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    const win = new EventTarget();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("addEventListener", win.addEventListener.bind(win));
    vi.stubGlobal("removeEventListener", win.removeEventListener.bind(win));
    got = [];
    signals = [];
    reply = async () => [];
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("每 5 秒一輪", async () => {
    start();
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(POLL_MS).toBe(5000);
    expect(signals).toHaveLength(4);
  });
  it("回到前景時放棄卡住的請求，馬上重抓", async () => {
    reply = (n) => (n === 2 ? new Promise(() => {}) : Promise.resolve([]));
    start();
    await vi.advanceTimersByTimeAsync(POLL_MS); // 第 2 個請求送出後卡住
    show("hidden");
    await vi.advanceTimersByTimeAsync(1000);
    show("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(signals[1].aborted).toBe(true);
    expect(signals).toHaveLength(3);
    expect(got).toHaveLength(2); // 第 1、3 個請求的資料
  });
  it("連線卡住 8 秒就放棄，接著繼續抓", async () => {
    reply = (n) => (n === 1 ? new Promise(() => {}) : Promise.resolve([]));
    start();
    await vi.advanceTimersByTimeAsync(8000);
    await vi.advanceTimersByTimeAsync(5);
    expect(got.map((l) => l.status)).toEqual(["error", "ok"]);
  });
  it("背景不抓；離開超過 1 分鐘回來先拿掉舊位置", async () => {
    start();
    await vi.advanceTimersByTimeAsync(0);
    show("hidden");
    await vi.advanceTimersByTimeAsync(90_000);
    expect(signals).toHaveLength(1);
    show("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(got.map((l) => l.status)).toEqual(["ok", "loading", "ok"]);
  });
});
