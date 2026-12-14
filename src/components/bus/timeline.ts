// 車輛的動畫時間線：事件驅動、固定時長。示範頁與正式頁共用這一份，同樣的事件、同樣的參數，畫出來的每一格都一樣。
//
// 事件只有兩種：
//   depart(from, to)  車離開一站：綠點縮回（shrink）→ 綠線從這站畫到下一站（drive，依 curve；drawDelay 之後才開始）→ 下一站淡綠（paleDelay、paleFade）
//   arrive()          車到站：綠線補完（最多 FINISH 毫秒）→ 綠點長出（grow＋overshoot，growDelay 之後）→ 外圈擴散一次（ripple）→ 綠線收回（retract）
// 行駛的快慢不看資料間隔、也不看 GPS 進度：時間只由參數決定。
// 位置用一個數字（沿路線的長度或 y 座標），由呼叫的人決定意義。
import { useEffect, useLayoutEffect, useRef } from "react";
import { TUNING, type Curve, type Params } from "./tuning";

/** 收到到站事件時，綠線還沒畫完的話，用這段時間補完（毫秒） */
const FINISH = 250;
/** 收到到站後，綠點長出來之前的小停頓不用：長出從線到站那一刻開始 */
/** 位置差小於這個值就算到位 */
const EPS = 0.5;

export type Pose = {
  /** 綠點所在的位置（離站時是出發的站，到站後是到的站） */
  dotAt: number;
  /** 綠點的大小倍率：0 是縮進站裡，1 是停靠，回彈時會略大於 1 */
  dot: number;
  /** 綠線的尾端與頭端 */
  tail: number;
  head: number;
  /** 綠線的不透明度（沒有線時是 0） */
  line: number;
  /** 下一站淡綠的不透明度（只在行駛中） */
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

export class LegPlayer {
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

  constructor(at: number) {
    this.from = this.to = this.head = this.tail = this.tail0 = this.dotAt = at;
    this.stopAt = at;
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

  depart(from: number, to: number) {
    this.stage = "road";
    this.from = this.head = this.tail = this.dotAt = from;
    this.to = to;
    this.t = 0;
  }

  arrive() {
    if (this.stage !== "road") return;
    this.stage = "arrive";
    this.tail0 = this.tail;
  }

  /** 第一次看到就已經在路上（剛打開頁面、資料跳站）：直接畫成行駛中、線已畫滿，不演離站 */
  cruise(from: number, to: number) {
    this.stage = "road";
    this.from = this.tail = this.tail0 = this.dotAt = from;
    this.to = this.head = to;
    this.t = 1e9;
  }

  /** 沒有行駛過程（資料跳站、剛出現）：直接停在這一站 */
  snap(at: number) {
    this.stage = "stop";
    this.from = this.to = this.head = this.tail = this.tail0 = this.dotAt = at;
    this.t = 0;
    this.landed = 1e9;
  }

  /** 推進 dt 毫秒，回傳這一格的畫面 */
  step(dt: number, P: Params = TUNING): Pose {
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
      // 資料先說到站：綠線很快補完，不讓它停在半路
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
    // 停靠：綠點長出來（若剛到站）、綠線收回
    this.landed += dt;
    const g = clamp01((this.landed - P.growDelay) / P.grow);
    const dot = this.landed < P.growDelay ? 0 : growEase(P.overshoot)(g);
    const r = RETRACT(clamp01(this.landed / P.retract));
    this.tail = this.tail0 + (this.head - this.tail0) * r;
    return this.pose({ dot, line: this.tail < this.head ? 1 : 0, pale: 0 });
  }

  private pose(x: { dot?: number; line?: number; pale?: number }): Pose {
    return {
      dotAt: this.dotAt,
      dot: x.dot ?? 1,
      tail: this.tail,
      head: this.head,
      line: x.line ?? 0,
      pale: x.pale ?? 0,
      seq: this.seq,
    };
  }
}

/** 每一格推進時間線，把畫面交給 paint（直接寫 DOM，不經過 React）。回傳的 player 由呼叫的人下 depart／arrive */
export function useLegPlayer(at: number, paint: (p: Pose) => void): LegPlayer {
  const player = useRef<LegPlayer | null>(null);
  if (!player.current) player.current = new LegPlayer(at);
  const p = player.current;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      paint(p.step(dt));
      raf = requestAnimationFrame(frame);
    };
    paint(p.step(0));
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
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
