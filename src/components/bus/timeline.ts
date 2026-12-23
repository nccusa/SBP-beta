// 車輛的動畫時間線：事件驅動、固定時長。示範頁與正式頁共用這一份，同樣的事件、同樣的參數，畫出來的每一格都一樣。
//
// 事件只有兩種：
//   depart(from, to)  車離開一站：藍點縮回（shrink）→ 藍線從這站畫到下一站（drive，依 curve；drawDelay 之後才開始）→ 下一站淡藍（paleDelay、paleFade）
//   arrive()          車到站：藍線補完（最多 FINISH 毫秒）→ 藍點長出（grow＋overshoot，growDelay 之後）→ 外圈擴散一次（ripple）→ 藍線收回（retract）
// 行駛的快慢不看資料間隔、也不看 GPS 進度：時間只由參數決定。
// 位置用一個數字（沿路線的長度或 y 座標），由呼叫的人決定意義。
import { useLayoutEffect, useRef } from "react";
import { frameTime, onFrame } from "./motion";
import { TIME } from "./time";
import { TUNING, type Curve, type Params } from "./tuning";

/** 收到到站事件時，藍線還沒畫完的話，用這段時間補完（毫秒） */
const FINISH = TIME.fade;
/** 收到到站後，藍點長出來之前的小停頓不用：長出從線到站那一刻開始 */
/** 位置差小於這個值就算到位 */
const EPS = 0.5;

export type Pose = {
  /** 藍點所在的位置（離站時是出發的站，到站後是到的站） */
  dotAt: number;
  /** 藍點的大小倍率：0 是縮進站裡，1 是停靠，回彈時會略大於 1 */
  dot: number;
  /** bar 模式：藍條的中心（沒有被起站、終點切掉之前） */
  center: number;
  /** 藍線的尾端與頭端 */
  tail: number;
  head: number;
  /** 藍線的不透明度（沒有線時是 0） */
  line: number;
  /** 下一站淡藍的不透明度（只在行駛中） */
  pale: number;
  /** 到站次數：每次到站完成時加一，用來觸發外圈擴散 */
  seq: number;
};

type Bez = (t: number) => number;
/** CSS cubic-bezier 的同一個解法，讓這裡的曲線和 CSS 動畫一樣 */
export function bezier(x1: number, y1: number, x2: number, y2: number): Bez {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      const d = dx(t);
      if (Math.abs(e) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(Math.min(1, Math.max(0, t)));
  };
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const CURVE: Record<Curve, (t: number) => number> = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  out: (t) => 1 - (1 - t) ** 2,
  in: (t) => t * t,
};
const SHRINK = bezier(0.4, 0, 1, 1);
const RETRACT = (t: number) => 1 - (1 - t) ** 3;
const growEase = (o: number) => bezier(0.34, 1 + o * 1.2, 0.64, 1);

/**
 * Figma realtimeBusState 的畫法（bar 模式，直線路線軸用）：
 *   停靠：站上一截藍短條穿過藍點（起站只有下半、終點只有上半，由畫的人用 bounds 遮掉）
 *   行駛：同一截藍條停在兩站正中間（資料只有「離站」「到站」，不假裝知道車開到哪）
 *   離站：藍點縮回，藍條從站上滑到路段中間（drive、curve）；到站：膠囊滑進下一站（retract 的時間），藍點長出＋擴散
 */
/** len：藍條長度，從頭到尾不變。行駛中只移動、不改長短，線才不會忽長忽短 */
export type BarOpts = { len: number; bounds: [number, number] };

export class LegPlayer {
  private bar: BarOpts | null = null;
  private c = 0; // bar 模式：藍條中心
  private c0 = 0;
  private stage: "stop" | "road" | "arrive" = "stop";
  private from = 0;
  private to = 0;
  private t = 0; // ms，離站或停靠後經過的時間
  private head = 0;
  private tail = 0;
  private tail0 = 0;
  private dotAt = 0;
  private seq = 0;
  private landed = 0; // 到站後經過的 ms
  private stopAt = 0;

  /** 有新事件時叫醒畫面的迴圈（useLegPlayer） */
  wake: (() => void) | null = null;

  constructor(at: number, bar?: BarOpts) {
    this.from = this.to = this.head = this.tail = this.tail0 = this.dotAt = at;
    this.stopAt = at;
    this.c = this.c0 = at;
    this.bar = bar ?? null;
  }

  /** 目前階段：stop 停靠、road 行駛中、arrive 收到到站、補線中 */
  get phase() {
    return this.stage;
  }
  /** 目前要去的那一站（行駛中才有意義） */
  get target() {
    return this.to;
  }
  get moving() {
    return this.stage === "road" || this.stage === "arrive";
  }

  /** 這個階段已經演完，之後每一格都一樣，不必再畫 */
  settled(P: Params = TUNING) {
    if (this.stage === "road") return this.t >= Math.max(P.drawDelay + P.drive * 1000, P.shrink, P.paleDelay + P.paleFade);
    return this.stage === "stop" && this.landed >= Math.max(P.growDelay + P.grow, P.retract);
  }

  depart(from: number, to: number) {
    this.stage = "road";
    this.c = this.c0 = from;
    this.from = this.head = this.tail = this.dotAt = from;
    this.to = to;
    this.t = 0;
    this.wake?.();
  }

  arrive() {
    if (this.stage !== "road") return;
    this.stage = "arrive";
    this.tail0 = this.tail;
    this.c0 = this.c;
    this.t = 0;
    this.wake?.();
  }

  /** 第一次看到就已經在路上（剛打開頁面、資料跳站）：直接畫成行駛中、線已畫滿，不演離站 */
  cruise(from: number, to: number) {
    this.stage = "road";
    this.from = this.tail = this.tail0 = this.dotAt = from;
    this.to = this.head = to;
    this.t = 1e9;
    this.c = this.c0 = (from + to) / 2;
    this.wake?.();
  }

  /** 沒有行駛過程（資料跳站、剛出現）：直接停在這一站 */
  snap(at: number) {
    this.stage = "stop";
    this.from = this.to = this.head = this.tail = this.tail0 = this.dotAt = at;
    this.t = 0;
    this.landed = 1e9;
    this.c = this.c0 = at;
    this.wake?.();
  }

  /** 推進 dt 毫秒，回傳這一格的畫面 */
  step(dt: number, P: Params = TUNING): Pose {
    if (this.bar) return this.stepBar(dt, P, this.bar);
    const span = this.to - this.from;
    if (this.stage === "road") {
      this.t += dt;
      const go = clamp01((this.t - P.drawDelay) / (P.drive * 1000));
      this.head = this.from + span * CURVE[P.curve](go);
      this.tail = this.from;
      this.dotAt = this.from;
      const shrink = 1 - SHRINK(clamp01(this.t / P.shrink));
      return this.pose({ dot: shrink, line: this.t >= P.drawDelay ? 1 : 0, pale: clamp01((this.t - P.paleDelay) / P.paleFade) });
    }
    if (this.stage === "arrive") {
      // 資料先說到站：藍線很快補完，不讓它停在半路
      const k = 1 - Math.exp(-dt / (FINISH / 4));
      this.head = Math.min(this.to, this.head + (this.to - this.head) * k + Math.abs(span) * dt / FINISH * 0.2);
      this.tail = this.tail0;
      if (Math.abs(this.to - this.head) < EPS) {
        this.head = this.to;
        this.stage = "stop";
        this.dotAt = this.to;
        this.tail0 = this.tail;
        this.landed = 0;
        this.seq += 1;
        return this.pose({ dot: 0, line: 1, pale: 0 });
      }
      return this.pose({ dot: 0, line: 1, pale: 0 });
    }
    // 停靠：藍點長出來（若剛到站）、藍線收回
    this.landed += dt;
    const g = clamp01((this.landed - P.growDelay) / P.grow);
    const dot = this.landed < P.growDelay ? 0 : growEase(P.overshoot)(g);
    const r = RETRACT(clamp01(this.landed / P.retract));
    this.tail = this.tail0 + (this.head - this.tail0) * r;
    return this.pose({ dot, line: this.tail < this.head ? 1 : 0, pale: 0 });
  }

  private stepBar(dt: number, P: Params, B: BarOpts): Pose {
    const mid = (this.from + this.to) / 2;
    const ease = bezier(0.42, 0, 0.58, 1);
    let dot = 1;
    let pale = 0;
    if (this.stage === "road") {
      this.t += dt;
      const go = CURVE[P.curve](clamp01((this.t - P.drawDelay) / (P.drive * 1000)));
      this.c = this.from + (mid - this.from) * go;
      dot = 1 - SHRINK(clamp01(this.t / P.shrink));
      pale = clamp01((this.t - P.paleDelay) / P.paleFade);
      this.dotAt = this.from;
    } else if (this.stage === "arrive") {
      // 藍條滑進下一站
      this.t += dt;
      const k = ease(clamp01(this.t / P.retract));
      this.c = this.c0 + (this.to - this.c0) * k;
      dot = 0;
      if (k >= 1) {
        this.stage = "stop";
        this.c = this.dotAt = this.to;
        this.landed = 0;
        this.seq += 1;
      }
    } else {
      this.landed += dt;
      const g = clamp01((this.landed - P.growDelay) / P.grow);
      dot = this.landed < P.growDelay ? 0 : growEase(P.overshoot)(g);
    }
    // 起站、終點只留站內那一半
    this.tail = Math.max(B.bounds[0], this.c - B.len / 2);
    this.head = Math.min(B.bounds[1], this.c + B.len / 2);
    return { dotAt: this.dotAt, dot, center: this.c, tail: this.tail, head: this.head, line: 1, pale, seq: this.seq };
  }

  private pose(x: { dot?: number; line?: number; pale?: number }): Pose {
    return {
      dotAt: this.dotAt,
      dot: x.dot ?? 1,
      center: this.c,
      tail: this.tail,
      head: this.head,
      line: x.line ?? 0,
      pale: x.pale ?? 0,
      seq: this.seq,
    };
  }
}

/**
 * 把時間線畫出來（paint 直接寫 DOM，不經過 React）。回傳的 player 由呼叫的人下 depart／arrive。
 * 只在有事件時才跑影格，演完就停；車停著或在路上等下一筆資料時完全不耗電。
 * hidden：這台車現在看不到（沒選中的方向、別的頁面）就不演，直接畫成最後的樣子。
 */
export function useLegPlayer(at: number, paint: (p: Pose) => void, bar?: BarOpts, hidden?: () => boolean): LegPlayer {
  const player = useRef<LegPlayer | null>(null);
  if (!player.current) player.current = new LegPlayer(at, bar);
  const p = player.current;
  useLayoutEffect(() => {
    let off: (() => void) | null = null;
    const wake = () => {
      if (hidden?.()) {
        // 到站要先收尾、再長出，最多三步就會停在最後的樣子
        for (let i = 0; i < 3 && !p.settled(); i++) p.step(1e6);
        paint(p.step(0));
        return;
      }
      paint(p.step(0));
      if (off) return;
      let last = performance.now();
      off = onFrame((now) => {
        const dt = frameTime(now - last) * 1000;
        last = Math.max(last, now);
        paint(p.step(dt));
        if (!p.settled()) return true;
        off = null;
        return false;
      });
    };
    p.wake = wake;
    wake();
    return () => {
      p.wake = null;
      off?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  return p;
}

/**
 * 把一台車的即時狀態翻成事件：離開一站（depart）、到站（arrive）。
 * pos(i)：第 i 站的位置。index 是車的站序（行駛中是出發站）。
 */
export function useLegEvents(player: LegPlayer, car: { at: number; onStop: boolean; exit?: string }, pos: (i: number) => number) {
  const prev = useRef<{ at: number; onStop: boolean } | null>(null);
  useLayoutEffect(() => {
    if (car.exit) return;
    const was = prev.current;
    prev.current = { at: car.at, onStop: car.onStop };
    if (!was) {
      // 第一次看到這台車：照它現在的狀態直接畫好，不演出現。停在站上就是停靠；已經離站就是行駛中（線畫滿）
      if (car.onStop) player.snap(pos(car.at));
      else player.cruise(pos(car.at), pos(car.at + 1));
      return;
    }
    if (car.onStop) {
      // 到站（或在站上）
      if (player.moving) {
        if (Math.abs(player.target - pos(car.at)) < EPS) player.arrive();
        else {
          // 中間有站沒收到：直接停在它現在的站
          player.snap(pos(car.at));
        }
      } else if (!was.onStop || was.at !== car.at) player.snap(pos(car.at));
      return;
    }
    // 行駛中（car.at 是出發站）
    if (was.onStop && was.at === car.at) {
      player.depart(pos(car.at), pos(car.at + 1));
    } else if (was.at !== car.at) {
      // 跨了一站沒收到停靠（資料漏掉）：直接畫成從現在這站出發、線畫滿
      player.cruise(pos(car.at), pos(car.at + 1));
    }
  }, [car.at, car.onStop, car.exit, player, pos]);
}
