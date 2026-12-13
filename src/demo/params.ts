// 三態動畫示範頁的可調參數：開出（去）、抵達（回）、到站外圈擴散。
// 面板上的每一列都從這裡產生；調好的值存在瀏覽器（localStorage），可以一鍵複製成 JSON 回報。

export type Ripple = "none" | "once" | "pulse" | "double";
export type Curve = "linear" | "inOut" | "out" | "in";

export type Params = {
  // 開出（去）
  dwell: number;
  shrink: number;
  drawDelay: number;
  drive: number;
  curve: Curve;
  lineWidth: number;
  // 抵達（回）
  grow: number;
  growDelay: number;
  overshoot: number;
  retract: number;
  paleFade: number;
  paleDelay: number;
  // 外圈擴散
  ripple: Ripple;
  rippleDur: number;
  rippleScale: number;
  rippleGap: number;
  keepRing: boolean;
};

export const DEFAULTS: Params = {
  dwell: 2.6,
  shrink: 320,
  drawDelay: 0,
  drive: 4.2,
  curve: "inOut",
  lineWidth: 4,
  grow: 520,
  growDelay: 0,
  overshoot: 0.45,
  retract: 450,
  paleFade: 420,
  paleDelay: 0,
  ripple: "once",
  rippleDur: 900,
  rippleScale: 2.4,
  rippleGap: 1600,
  keepRing: true,
};

type NumKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params];
export type Slider = { key: NumKey; label: string; min: number; max: number; step: number; unit: string; hint?: string };

export const DEPART: Slider[] = [
  { key: "dwell", label: "停站時間", min: 0.5, max: 8, step: 0.1, unit: "秒", hint: "自動播放時在站停多久" },
  { key: "shrink", label: "綠點縮回", min: 80, max: 1200, step: 20, unit: "ms" },
  { key: "drawDelay", label: "描線延遲", min: 0, max: 1000, step: 20, unit: "ms", hint: "綠點開始縮回後多久才開始畫線" },
  { key: "drive", label: "行駛時間", min: 1, max: 12, step: 0.1, unit: "秒", hint: "線從這站畫到下一站" },
  { key: "lineWidth", label: "綠線粗細", min: 2, max: 8, step: 0.5, unit: "px" },
];

export const ARRIVE: Slider[] = [
  { key: "grow", label: "長出時間", min: 150, max: 1500, step: 10, unit: "ms" },
  { key: "growDelay", label: "長出延遲", min: 0, max: 600, step: 10, unit: "ms", hint: "線到站後多久開始長" },
  { key: "overshoot", label: "回彈幅度", min: 0, max: 1, step: 0.05, unit: "", hint: "0 是不超出，越大越有彈性" },
  { key: "retract", label: "綠線收回", min: 80, max: 1500, step: 20, unit: "ms" },
  { key: "paleFade", label: "淡綠淡入", min: 80, max: 2000, step: 20, unit: "ms", hint: "下一站出現的淡化時間" },
  { key: "paleDelay", label: "淡綠延遲", min: 0, max: 1500, step: 20, unit: "ms", hint: "到站後多久才亮下一站" },
];

export const RIPPLE: Slider[] = [
  { key: "rippleDur", label: "擴散時間", min: 300, max: 3000, step: 20, unit: "ms" },
  { key: "rippleScale", label: "擴散大小", min: 1.3, max: 4, step: 0.1, unit: "倍" },
  { key: "rippleGap", label: "重複間隔", min: 600, max: 4000, step: 50, unit: "ms", hint: "方案 B 用" },
];

export const RIPPLES: { value: Ripple; label: string; desc: string }[] = [
  { value: "once", label: "A 單次", desc: "到站時外圈擴散一次後淡出，留下固定外框" },
  { value: "pulse", label: "B 持續", desc: "停在站上時每隔一段時間擴散一圈（像雷達）" },
  { value: "double", label: "C 雙圈", desc: "到站時兩圈先後擴散，像水波，之後靜止" },
  { value: "none", label: "無", desc: "不擴散，只有固定外框（現行）" },
];

export const CURVES: { value: Curve; label: string }[] = [
  { value: "inOut", label: "緩入緩出" },
  { value: "linear", label: "等速" },
  { value: "out", label: "先快後慢" },
  { value: "in", label: "先慢後快" },
];

export const curveOf = (c: Curve) => (t: number) =>
  c === "linear" ? t : c === "out" ? 1 - (1 - t) ** 2 : c === "in" ? t * t : t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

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
