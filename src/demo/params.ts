// 示範頁的參數面板：預設值就是正式頁用的 TUNING，調整只影響示範頁（不寫回正式頁）。
// 面板上的每一列從這裡產生；調好的值存在瀏覽器（localStorage），可以一鍵複製成 JSON 回報。
import { TUNING, type Curve, type Params, type Ripple } from "@/components/bus/tuning";

export type { Curve, Params, Ripple };
export const DEFAULTS: Params = TUNING;

export type Slider = { key: NumKey; label: string; min: number; max: number; step: number; unit: string; hint?: string };
type NumKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params];

export const DEPART: Slider[] = [
  { key: "shrink", label: "藍點縮回", min: 80, max: 1200, step: 20, unit: "ms" },
  { key: "drawDelay", label: "描線延遲", min: 0, max: 1000, step: 20, unit: "ms", hint: "藍點開始縮回後多久才開始畫線" },
  { key: "drive", label: "行駛時間", min: 0.2, max: 12, step: 0.1, unit: "秒", hint: "線從這站畫到下一站" },
  { key: "lineWidth", label: "藍線粗細", min: 2, max: 8, step: 0.5, unit: "px" },
  { key: "dwell", label: "停站時間", min: 0.5, max: 8, step: 0.1, unit: "秒", hint: "示範頁循環用，正式頁不用" },
];

export const ARRIVE: Slider[] = [
  { key: "grow", label: "長出時間", min: 150, max: 1500, step: 10, unit: "ms" },
  { key: "growDelay", label: "長出延遲", min: 0, max: 600, step: 10, unit: "ms", hint: "線到站後多久開始長" },
  { key: "overshoot", label: "回彈幅度", min: 0, max: 1, step: 0.05, unit: "", hint: "0 是不超出，越大越有彈性" },
  { key: "retract", label: "藍線收回", min: 80, max: 1500, step: 20, unit: "ms" },
  { key: "paleFade", label: "淡藍淡入", min: 80, max: 2000, step: 20, unit: "ms", hint: "下一站出現的淡化時間" },
  { key: "paleDelay", label: "淡藍延遲", min: 0, max: 1500, step: 20, unit: "ms", hint: "離站後多久才亮下一站" },
];

export const RIPPLE: Slider[] = [
  { key: "rippleDur", label: "擴散時間", min: 300, max: 3000, step: 20, unit: "ms" },
  { key: "rippleScale", label: "擴散大小", min: 1.3, max: 4, step: 0.1, unit: "倍" },
  { key: "rippleGap", label: "重複間隔", min: 600, max: 4000, step: 50, unit: "ms", hint: "pulse（持續）用" },
];

export const RIPPLES: { value: Ripple; label: string; desc: string }[] = [
  { value: "once", label: "A 單次", desc: "到站時外圈擴散一次後淡出，留下固定外框" },
  { value: "pulse", label: "B 持續", desc: "停在站上時每隔一段時間擴散一圈（像雷達）" },
  { value: "double", label: "C 雙圈", desc: "到站時兩圈先後擴散，像水波，之後靜止" },
  { value: "none", label: "無", desc: "不擴散，只有固定外框" },
];

export const CURVES: { value: Curve; label: string }[] = [
  { value: "inOut", label: "緩入緩出" },
  { value: "linear", label: "等速" },
  { value: "out", label: "先快後慢" },
  { value: "in", label: "先慢後快" },
];

const STORE = "anim-demo-params";
export function loadParams(): Params {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}
export const saveParams = (p: Params) => {
  try {
    localStorage.setItem(STORE, JSON.stringify(p));
  } catch {
    // 無痕模式存不了就算了
  }
};
