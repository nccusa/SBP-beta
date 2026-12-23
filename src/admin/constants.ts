// 開發用檢視頁第 9 區的常數表：從原始碼找出那一行，值與行號永遠是現在的程式。
// 找不到時 constants.test.ts 會失敗，提醒改了程式要一起改這張表。
import dataSrc from "@/data.ts?raw";
import liveSrc from "@/live.ts?raw";
import geoSrc from "@/geo.ts?raw";
import motionSrc from "@/components/bus/motion.ts?raw";
import timeSrc from "@/components/bus/time.ts?raw";
import vehiclesSrc from "@/components/bus/vehicles.ts?raw";
import logicSrc from "@/logic.ts?raw";

const SRC: Record<string, string> = {
  "src/data.ts": dataSrc,
  "src/live.ts": liveSrc,
  "src/geo.ts": geoSrc,
  "src/components/bus/motion.ts": motionSrc,
  "src/components/bus/time.ts": timeSrc,
  "src/components/bus/vehicles.ts": vehiclesSrc,
  "src/logic.ts": logicSrc,
};
const CONSTS: [file: string, find: string, label: string][] = [
  ["src/live.ts", "POLL_MS =", "輪詢週期"],
  ["src/live.ts", "GPS_MAX_AGE =", "GPS 多久沒更新就當離線"],
  ["src/live.ts", "MOVING_MAX_AGE =", "離站後多久沒抵達下一站就不畫（也是折返推定的上限）"],
  ["src/live.ts", "KEEP_ON_ERROR =", "抓取失敗時沿用舊資料多久"],
  ["src/live.ts", "FETCH_TIMEOUT =", "一次請求最久等多久"],
  ["src/live.ts", 'DutyStatus === "2"', "收班車：去程不畫、返程畫完"],
  ["src/live.ts", "export function mergeGps", "GPS 漏列沿用上一輪（受 GPS_MAX_AGE 限制）"],
  ["src/components/bus/vehicles.ts", "PARK_MINS =", "發車前 3 分鐘預設車停在行政大樓"],
  ["src/components/bus/vehicles.ts", "p === end && !b.onStop", "離開返程終點的車不畫"],
  ["src/logic.ts", "GRACE_MINS =", "發車後 3 分鐘內仍算這一班"],
  ["src/data.ts", 'id: "1", no: "1", name: "政大 1 路", days', "1 路服務時間"],
  ["src/logic.ts", "LIVE_LEAD =", "首班前幾分鐘開始抓即時資料"],
  ["src/logic.ts", "LIVE_TAIL =", "末班發車後再抓幾分鐘"],
  ["src/data.ts", "HOLIDAYS_UNTIL =", "國定假日表涵蓋到哪一天"],
  ["src/logic.ts", "QUEUE_SWITCH =", "平日 3 路排隊側切換"],
  ["src/geo.ts", "MARK_METERS =", "標「離你最近的站」距離上限"],
  ["src/geo.ts", "NEAR_METERS =", "自動選方向距離上限"],
  ["src/components/bus/motion.ts", "TRAIL =", "車身後的線收進車裡的快慢"],
  ["src/components/bus/motion.ts", "GLIDE_SLACK =", "車依資料間隔滑行（多留的時間比例）"],
  ["src/components/bus/time.ts", "TIME =", "全站動畫時間：按下、原地變化、移動"],
];

export function locateConstants() {
  return CONSTS.map(([file, find, label]) => {
    const lines = SRC[file].split("\n");
    const i = lines.findIndex((l) => l.includes(find));
    return { file, line: i + 1, label, code: i >= 0 ? lines[i].trim() : "（找不到，程式可能改過）" };
  });
}
