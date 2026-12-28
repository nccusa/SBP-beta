// 全站動畫只有四個時間，其他動畫檔都從這裡拿，不自己寫數字。同一個操作裡的東西一起開始、一起結束。
//   tap    按下去的回饋
//   fade   留在原地的變化：淡入淡出、換色、換字、放開彈回
//   move   換位置的東西，和到站時藍點長出、外圈擴散
//   page   整頁推進、推出。曲線和 move 一樣，但距離是切換器選取塊的 2.4 倍（417 px 對 173 px），
//          同樣用 500 ms 加速度就是 2.4 倍，看起來太快（Sami 2026-12-28）。時間乘上 √2.4 ≈ 1.5，加速度才會一樣
// styles.css 的 --fade、--move 是同一組數字（styles.test.ts 會比對）。
// 不在這裡的：等待資料的時間、車依即時資料滑行的速度（motion.ts），那些不是動畫長度。

/** ms；step 是一個接一個出現時的間隔 */
export const TIME = { tap: 100, fade: 250, move: 500, page: 750, step: 30 };

/** 換位置用：慢起步、慢停。起步太快的曲線走長距離時前 0.1 秒就走掉大半，看起來像用跳的 */
export const GLIDE_POINTS = [0.45, 0, 0.2, 1] as const;
export const GLIDE = `cubic-bezier(${GLIDE_POINTS.join()})`;
/** 會略微超出再回來：放開彈回、箭頭落下、標誌彈出 */
export const SPRING = "cubic-bezier(.34,1.35,.64,1)";
