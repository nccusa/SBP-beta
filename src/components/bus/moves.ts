// 每一種操作怎麼用全站的四個時間（time.ts）。做法在 stage.ts（換頁）、scene.ts 與 transitions.ts（頁內）。
import { TIME } from "./time";

/** 一進一出的動作裡，淡出、淡入各佔全長的比例 */
const PART = Math.min(0.6, TIME.fade / TIME.move);

/** 時間一律來自 TIME（time.ts）；距離是 px */
export const MOTION = {
  /** 換頁：新的一頁從右邊推進來（shade 是左緣影子的寬度），原本那一頁往左讓畫面寬的 away；返回反過來。寬螢幕只上移 rise（lift）、淡入 fade，距離短，用一般的時間 */
  nav: { dur: TIME.page, away: 0.3, shade: 24, lift: TIME.move, fade: TIME.fade, rise: 12 },
  /** 按下去：縮小到 scale，放開彈回；路線列的箭頭前移 nudge */
  press: { scale: 0.95, down: TIME.tap, up: TIME.fade, nudge: 4 },
  /** 切換語言：舊的字原地淡出（leave），換字，新的字淡入（fade）；位置變了的東西同時移過去 */
  lang: { dur: TIME.move, leave: TIME.move - TIME.fade, fade: TIME.fade },
  /** 展開更早的班次：下方讓出位置，讓到哪一列，那一列才淡入 */
  fold: { dur: TIME.move, fade: TIME.fade },
  /** 切換平日、假日 */
  day: { dur: TIME.move, leave: TIME.move * (0.95 - PART), fade: TIME.fade, rise: 12 },
  /**
   * 切換去程、返程（shift 是 Sami 2026-12-22 選的）。選取塊帶著整件事走，其他東西不會先換完：
   *   一直在的（選取塊、路線軸、你所在的站、卡片下緣、下面的區塊）從頭移到尾，同一個時間與曲線
   *   舊的站名、車：選取塊離開時退場（前 leave）；新的：選取塊快到時進場（從 enter 開始，花 fade）
   *   tint：標籤換色，落在選取塊經過的那一段
   * 比例都是相對 dur
   */
  dir: { dur: TIME.move, shift: 12, leave: PART, enter: 0.95 - PART, fade: PART, tint: { delay: 0.18, dur: PART } },
  /** 定位決定方向時：站名、車淡入，下面的區塊讓位 */
  settle: { dur: TIME.move, fade: TIME.fade },
  /** 打開網站：站點本來就在，路線由上往下連起來；每條路線間隔 routes */
  intro: { dur: TIME.move, routes: TIME.step },
  /** 介紹頁換卡 */
  guide: { dur: TIME.move, leave: TIME.move - TIME.fade, fade: TIME.fade, shift: 28 },
  /** 標出離你最近的站：箭頭落下 drop */
  here: { dur: TIME.move, fade: TIME.fade, drop: 14 },
};
