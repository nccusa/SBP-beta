// 全站動畫只有三個時間，其他動畫檔都從這裡拿，不自己寫數字。同一個操作裡的東西一起開始、一起結束。
//   tap    按下去的回饋
//   fade   留在原地的變化：淡入淡出、換色、換字、放開彈回
//   move   換位置的東西，和到站時藍點長出、外圈擴散
// styles.css 的 --fade、--move 是同一組數字（styles.test.ts 會比對）。
// 不在這裡的：等待資料的時間、車依即時資料滑行的速度（motion.ts），那些不是動畫長度。

/** ms；step 是一個接一個出現時的間隔 */
export const TIME = { tap: 100, fade: 250, move: 500, step: 30 };

/** 換位置用：慢起步、慢停。起步太快的曲線走長距離時前 0.1 秒就走掉大半，看起來像用跳的 */
export const GLIDE_POINTS = [0.45, 0, 0.2, 1] as const;
export const GLIDE = `cubic-bezier(${GLIDE_POINTS.join()})`;
/** 只給進路線頁的標題：它穿過整個新頁面，要先讓開，內容才能馬上出現。時間一樣，只是起步快 */
export const SWIFT = "cubic-bezier(.32,.72,0,1)";
/** 會略微超出再回來：放開彈回、箭頭落下、標誌彈出 */
export const SPRING = "cubic-bezier(.34,1.35,.64,1)";
