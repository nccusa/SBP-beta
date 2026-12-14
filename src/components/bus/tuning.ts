// 動畫參數（示範頁 anim-demo.html 調定的一組，2026-12-14 Sami 確認）。
// 只放正式頁用得到的：示範頁的停站、行駛時間來自模擬班表，正式頁的車由即時資料帶動，所以沒有對應值。
export const TUNING = {
  /** 綠點收回後，綠線收進車裡的時間（ms）：換算成 motion.ts 的 TRAIL 彈簧 */
  retract: 450,
  /** 淡綠（預計抵達）淡入時間與延遲（ms） */
  paleFade: 420,
  paleDelay: 400,
  /** 到站外圈擴散（方案 B 持續）：擴散時間、擴散大小、重複間隔 */
  rippleDur: 700,
  rippleScale: 1.8,
  rippleGap: 2500,
} as const;
