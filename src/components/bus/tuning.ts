// 動畫參數：示範頁（anim-demo.html）與正式頁共用，兩邊讀同一份 TUNING，時間線程式也是同一份（timeline.ts）。
// 2026-12-14 Sami 指定的這一組：離站 shrink→描線（drive，inOut）→淡藍；到站 grow＋overshoot→外圈擴散（once）→retract 收線。
// 2026-12-24 時間改用全站共用的 TIME（time.ts）；回彈、擴散大小等樣子不變。
import { TIME } from "./time";

export type Ripple = "none" | "once" | "pulse" | "double";
export type Curve = "linear" | "inOut" | "out" | "in";

export type Params = {
  /** 示範頁循環用：在站停多久（ms 以外的秒數）。正式頁不用 */
  dwell: number;
  /** 離站：藍點縮回的時間（ms） */
  shrink: number;
  /** 離站：藍點開始縮回後多久才開始畫線（ms） */
  drawDelay: number;
  /** 行駛：線從這站畫到下一站的時間（秒） */
  drive: number;
  /** 描線速度曲線 */
  curve: Curve;
  /** 藍線粗細（px） */
  lineWidth: number;
  /** 到站：藍點長出時間（ms）與延遲（ms），回彈幅度 0–1 */
  grow: number;
  growDelay: number;
  overshoot: number;
  /** 到站：藍線收回的時間（ms） */
  retract: number;
  /** 淡藍（預計抵達）：淡入時間與延遲（ms） */
  paleFade: number;
  paleDelay: number;
  /** 到站外圈擴散：方式、時間（ms）、大小（倍）、重複間隔（ms，pulse 用） */
  ripple: Ripple;
  rippleDur: number;
  rippleScale: number;
  rippleGap: number;
  /** 固定外框是否保留 */
  keepRing: boolean;
};

export const TUNING: Params = {
  dwell: 2.6,
  shrink: TIME.fade,
  drawDelay: 0,
  drive: TIME.move / 1000,
  curve: "inOut",
  lineWidth: 4,
  grow: TIME.move,
  growDelay: 0,
  overshoot: 0.45,
  retract: TIME.move,
  paleFade: TIME.fade,
  paleDelay: 0,
  ripple: "once",
  rippleDur: TIME.move,
  rippleScale: 2.4,
  rippleGap: 1600,
  keepRing: true,
};
