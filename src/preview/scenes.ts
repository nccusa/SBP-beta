// 動畫清單：每一段的起始畫面、演出步驟與時間。時間全部讀正式頁的常數，改了參數這裡會跟著變。
import { FADE, EXIT_MS } from "@/components/bus/motion";
import { MOTION } from "@/components/bus/moves";
import { TIME } from "@/components/bus/time";
import { TUNING as T } from "@/components/bus/tuning";
import type { Dir } from "@/data";
import { STOP_COORDS, type LatLon } from "@/geo";
import type { Bus } from "./world";

export type Setup = { hash?: string; buses?: Bus[]; geo?: boolean; pos?: LatLon | null; delay?: number; /** 停在介紹頁 */ guide?: boolean; /** 先捲到這個元素 */ scroll?: string };
/** 手機畫面提供給劇本用的動作（phone.tsx） */
export type Stage = {
  say: (text: string) => void;
  wait: (ms: number) => Promise<void>;
  buses: (list: Bus[]) => void;
  advance: (sec: number) => void;
  place: (pos: LatLon | null) => void;
  /** 重新打開網站，不跳過進場 */
  open: (s: Setup) => Promise<void>;
  tap: (sel: string) => Promise<void>;
  /** 按住再放開，不點下去 */
  press: (sel: string, ms: number) => Promise<void>;
};
export type Scene = { id: string; group: string; name: string; when: string; spec: [string, string][]; setup: Setup; play: (s: Stage) => Promise<void> };

const ms = (n: number) => `${Math.round(n)} ms`;
const { dur, shift, leave, enter, fade } = MOTION.dir;
const DIR_SPEC: [string, string][] = [
  ["選取塊、卡片下緣", ms(dur)],
  ["舊的站名、車退場", `0～${ms(Math.round(dur * leave))}`],
  ["新的站名、車進場", `${shift}px・${Math.round(dur * enter)}～${ms(Math.round(dur * (enter + fade)))}`],
];
const at = (stop: string, onStop = true, dir: Dir = "up", id = "A", no = "3"): Bus => ({ id, no, dir, stop, onStop });
const many = (n: number, stop: string, onStop = true) => Array.from({ length: n }, (_, i) => at(stop, onStop, "up", "ABCDE"[i]));
const dirTab = (n: 1 | 2) => `main [role="radiogroup"] [role="radio"]:nth-of-type(${n})`;
const row = (no: string) => `ul.numo-card a[href="#route-${no}"]`;

const LEAVE: Scene["spec"] = [["藍點縮回", ms(T.shrink)], ["藍線往下一段移動", `${T.drive * 1000} ms`], ["下一站淡藍淡入", ms(T.paleFade)], ["膠囊換字", ms(FADE)]];
const LAND: Scene["spec"] = [["藍點長出", ms(T.grow)], ["藍線收回", ms(T.retract)], ["外圈擴散一次", ms(T.rippleDur)], ["膠囊換字", ms(FADE)]];

export const SCENES: Scene[] = [
  {
    id: "drive", group: "公車", name: "連續行駛三站", when: "從離站、行駛到抵達，連續看一遍",
    spec: [...LEAVE.slice(0, 3), ...LAND], setup: { hash: "route-3", buses: [at("行政大樓")] },
    async play(s) {
      const stops = ["行政大樓", "百年樓", "藝文中心", "好漢坡"];
      for (let i = 0; i < 3; i++) {
        s.say(`離開${stops[i]}`);
        s.buses([at(stops[i], false)]);
        await s.wait(T.drive * 1000 + 900);
        s.say(`抵達${stops[i + 1]}`);
        s.buses([at(stops[i + 1])]);
        await s.wait(1700);
      }
    },
  },
  {
    id: "leave", group: "公車", name: "離站", when: "資料回報車離開這一站",
    spec: LEAVE, setup: { hash: "route-3", buses: [at("百年樓")] },
    async play(s) {
      s.say("離開百年樓，往藝文中心");
      s.buses([at("百年樓", false)]);
      await s.wait(T.drive * 1000 + 900);
    },
  },
  {
    id: "arrive", group: "公車", name: "到站", when: "資料回報車抵達這一站",
    spec: LAND, setup: { hash: "route-3", buses: [at("百年樓", false)] },
    async play(s) {
      s.say("抵達藝文中心");
      s.buses([at("藝文中心")]);
      await s.wait(1700);
    },
  },
  {
    id: "home-bus", group: "公車", name: "首頁路線圖的離站、到站", when: "同一件事在首頁的樣子",
    spec: [...LEAVE.slice(0, 3), ...LAND.slice(0, 3)], setup: { buses: [at("百年樓"), at("好漢坡", true, "up", "B", "2")] },
    async play(s) {
      s.say("2 路、3 路離站");
      s.buses([at("百年樓", false), at("好漢坡", false, "up", "B", "2")]);
      await s.wait(T.drive * 1000 + 900);
      s.say("2 路、3 路到站");
      s.buses([at("藝文中心"), at("自強一二三舍", true, "up", "B", "2")]);
      await s.wait(1700);
    },
  },
  {
    id: "soon", group: "公車", name: "倒數變成「進站中」", when: "下一站剩一分鐘內",
    spec: [["膠囊換字", ms(FADE)], ["數字滾動", ms(FADE)]], setup: { hash: "route-3", buses: [at("山居學習中心", false, "down")] },
    async play(s) {
      s.say("過了一分鐘");
      s.advance(60);
      await s.wait(1200);
      s.say("剩不到一分鐘：進站中");
      s.advance(60);
      await s.wait(1000);
    },
  },
  {
    id: "count", group: "公車", name: "同一站 1、2、3 台", when: "同一站的車變多、變少",
    spec: [["標籤", "直接換，站名不動"]], setup: { hash: "route-3", buses: many(1, "藝文中心") },
    async play(s) {
      for (const n of [2, 3, 2, 1]) {
        s.say(`${n} 台停在藝文中心`);
        s.buses(many(n, "藝文中心"));
        await s.wait(1100);
      }
    },
  },
  {
    id: "turn", group: "公車", name: "折返", when: "車離開折返站，改由返程接手",
    spec: [["去程的車淡出", ms(FADE)], ["返程亮點延遲", ms(FADE)], ["亮點淡入", ms(FADE)]], setup: { hash: "route-3", buses: [at("山居學習中心")] },
    async play(s) {
      s.say("離開山居學習中心，去程不再顯示");
      s.buses([at("山居學習中心", false)]);
      await s.wait(1600);
      s.say("切到返程，車在這裡");
      await s.tap(dirTab(2));
      await s.wait(1200);
    },
  },
  {
    id: "lost", group: "公車", name: "訊號中斷、恢復", when: "車突然沒有資料，之後又回來",
    spec: [["原地淡出", ms(FADE)], ["元素移除", ms(EXIT_MS)]], setup: { hash: "route-3", buses: [at("藝文中心")] },
    async play(s) {
      s.say("訊號中斷");
      s.buses([]);
      await s.wait(1500);
      s.say("訊號恢復");
      s.buses([at("藝文中心")]);
      await s.wait(1200);
    },
  },
  {
    id: "intro", group: "首頁", name: "打開網站的進場", when: "第一次畫出路線圖",
    spec: [["路線由上往下連起來", ms(MOTION.intro.dur)], ["每條路線間隔", ms(MOTION.intro.routes)]], setup: { buses: [at("百年樓")] },
    async play(s) {
      s.say("打開網站");
      await s.open({ buses: [at("百年樓")] });
      await s.wait(900);
    },
  },
  {
    id: "locate", group: "首頁", name: "定位決定方向", when: "打開時人在要下山的站",
    spec: [["最多等", "900 ms"], ["下方區塊讓位", ms(MOTION.settle.dur)], ["站名、車淡入", ms(MOTION.settle.fade)], ["路線連起來", ms(MOTION.intro.dur)]],
    setup: { geo: true, pos: STOP_COORDS["山居學習中心"], buses: [at("好漢坡", true, "down")] },
    async play(s) {
      s.say("人在山居學習中心，打開網站");
      await s.open({ geo: true, pos: STOP_COORDS["山居學習中心"], delay: 500, buses: [at("好漢坡", true, "down")] });
      await s.wait(1500);
    },
  },
  {
    id: "here", group: "首頁", name: "標出離你最近的站", when: "位置比畫面晚到",
    spec: [["箭頭落下", `${MOTION.here.drop}px・${ms(MOTION.here.dur)}`], ["藍底淡入", ms(MOTION.here.fade)]], setup: { geo: true, buses: [at("百年樓")] },
    async play(s) {
      s.say("位置來了：好漢坡");
      s.place(STOP_COORDS["好漢坡"]);
      await s.wait(1000);
    },
  },
  {
    id: "digits", group: "首頁", name: "倒數數字", when: "每過一分鐘",
    spec: [["變動的那一位滾上來", ms(FADE)]], setup: { buses: [at("百年樓")] },
    async play(s) {
      for (let i = 0; i < 2; i++) {
        s.say("過了一分鐘");
        s.advance(60);
        await s.wait(900);
      }
    },
  },
  {
    id: "dir", group: "操作", name: "首頁切換去程、返程", when: "按方向切換器",
    spec: DIR_SPEC,
    setup: { buses: [at("百年樓"), at("好漢坡", true, "down", "B", "2")] },
    async play(s) {
      s.say("切到返程");
      await s.tap(dirTab(2));
      await s.wait(1100);
      s.say("切回去程");
      await s.tap(dirTab(1));
      await s.wait(1000);
    },
  },
  {
    id: "route-dir", group: "操作", name: "路線頁切換方向", when: "按方向切換器",
    spec: DIR_SPEC,
    setup: { hash: "route-2", buses: [at("藝文中心", true, "up", "A", "2"), at("好漢坡", false, "down", "B", "2")] },
    async play(s) {
      s.say("切到返程");
      await s.tap(dirTab(2));
      await s.wait(1100);
      s.say("切回去程");
      await s.tap(dirTab(1));
      await s.wait(1000);
    },
  },
  {
    id: "open-route", group: "操作", name: "進入路線頁、返回", when: "按首頁的路線，再按返回；班表與規定也一樣",
    spec: [["新的一頁推進來", ms(MOTION.nav.dur)], ["原本那一頁往左讓", `${MOTION.nav.away * 100}%`], ["返回時推出去", ms(MOTION.nav.dur)]],
    setup: { buses: [at("百年樓")], scroll: row("3") },
    async play(s) {
      s.say("進入政大三路");
      await s.tap(row("3"));
      await s.wait(1300);
      s.say("返回首頁");
      await s.tap('header button[aria-label="返回"]');
      await s.wait(900);
    },
  },
  {
    id: "press", group: "操作", name: "按下去的回饋", when: "手指按住、放開",
    spec: [["縮小", ms(MOTION.press.down)], ["彈回", ms(MOTION.press.up)], ["箭頭前移", `${MOTION.press.nudge}px`]], setup: { scroll: row("2") },
    async play(s) {
      s.say("按住路線列");
      await s.press(row("2"), 500);
      await s.wait(700);
      s.say("按住切換器");
      await s.press(dirTab(2), 500);
      await s.wait(700);
    },
  },
  {
    id: "fold", group: "操作", name: "展開更早的班次", when: "按「更早的幾個小時」",
    spec: [["下方讓位", ms(MOTION.fold.dur)], ["讓到哪一列，那一列淡入", ms(MOTION.fold.fade)], ["收起", "同一段倒著走"]], setup: { hash: "route-3", scroll: "details summary" },
    async play(s) {
      s.say("展開");
      await s.tap("details summary");
      await s.wait(1200);
      s.say("收起");
      await s.tap("details summary");
      await s.wait(700);
    },
  },
  {
    id: "day", group: "操作", name: "切換平日、假日", when: "在班表與規定頁",
    spec: [["選取塊", ms(MOTION.day.dur)], ["舊的卡片退場", `0～${ms(MOTION.day.leave)}`], ["新的卡片進場", `上移 ${MOTION.day.rise}px・${Math.round(MOTION.day.leave)}～${ms(MOTION.day.leave + MOTION.day.fade)}`]], setup: { hash: "info" },
    async play(s) {
      s.say("切到假日");
      await s.tap(dirTab(2));
      await s.wait(1100);
      s.say("切回平日");
      await s.tap(dirTab(1));
      await s.wait(900);
    },
  },
  {
    id: "lang", group: "操作", name: "切換中文、英文", when: "按右上角的語言按鈕",
    spec: [["按鈕的字滾上來", ms(FADE)], ["舊的字淡出", `0～${ms(MOTION.lang.leave)}`], ["新的字淡入、位置移動", `${MOTION.lang.leave}～${ms(MOTION.lang.dur)}`]],
    setup: { buses: [at("百年樓"), at("好漢坡", false, "up", "B", "2")] },
    async play(s) {
      s.say("切到英文");
      await s.tap("header button[lang]");
      await s.wait(1300);
      s.say("切回中文");
      await s.tap("header button[lang]");
      await s.wait(1000);
    },
  },
  {
    id: "guide", group: "介紹頁", name: "標誌彈出、換卡", when: "第一次打開網站",
    spec: [["標誌彈出", ms(TIME.move)], ["舊的卡片淡出", `0～${ms(MOTION.guide.leave)}`], ["新的卡片滑入", `${MOTION.guide.shift}px・${MOTION.guide.leave}～${ms(MOTION.guide.dur)}`]], setup: { guide: true },
    async play(s) {
      s.say("第一張：標誌彈出");
      await s.open({ guide: true });
      await s.wait(1400);
      s.say("第二張：路線圖示範");
      await s.tap("main > div:last-child button");
      await s.wait(6500);
      s.say("第三張：定位");
      await s.tap("main > div:last-child button");
      await s.wait(1200);
    },
  },
];
