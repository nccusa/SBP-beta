// 全站動畫試驗台（motion-lab.html）的候選清單：每一項的評估、可調參數與預設值。
// 這裡只描述，動畫本身在 effects.ts；正式頁（index.html）不含這個資料夾的任何程式。
export type Id = "nav" | "press" | "count" | "fold" | "day" | "dir" | "intro" | "guide" | "here" | "notice";
export type Decision = "yes" | "maybe" | "no";

export type Range = { kind: "range"; key: string; label: string; min: number; max: number; step: number; unit?: string; def: number };
export type Choice = { kind: "choice"; key: string; label: string; options: { value: string; label: string }[]; def: string };
export type Param = Range | Choice;
export type Values = Record<string, number | string>;

export type Item = {
  id: Id;
  name: string;
  where: string;
  /** 建議程度 */
  level: "建議" | "可考慮" | "效益較低";
  now: string;
  next: string;
  why: string;
  risk: string;
  def: Decision;
  params: Param[];
};

const range = (key: string, label: string, def: number, min: number, max: number, step: number, unit = "ms"): Range => ({ kind: "range", key, label, def, min, max, step, unit });
const choice = (key: string, label: string, def: string, options: [string, string][]): Choice => ({ kind: "choice", key, label, def, options: options.map(([value, l]) => ({ value, label: l })) });
const curve = (def = "ios") =>
  choice("curve", "速度曲線", def, [
    ["ios", "iOS 滑順"],
    ["inOut", "平均加減速"],
    ["spring", "輕微回彈"],
  ]);

export const CURVES: Record<string, string> = {
  ios: "cubic-bezier(.32,.72,0,1)",
  inOut: "cubic-bezier(.45,0,.55,1)",
  spring: "cubic-bezier(.34,1.35,.64,1)",
};

export const ITEMS: Item[] = [
  {
    id: "nav",
    name: "進出路線頁",
    where: "首頁的路線列 ⇄ 路線頁、班表頁",
    level: "建議",
    now: "整頁直接換掉，返回時回到首頁最上面。",
    next: "點的那一列標題移到頁首，成為新頁的標題；返回時原路退回那一列。",
    why: "最常用的操作，也是最容易忘記自己從哪裡來的地方。",
    risk: "用瀏覽器內建的 View Transitions，不加套件。舊版瀏覽器會維持直接換頁。返回時要保留捲動位置。",
    def: "yes",
    params: [
      choice("style", "方式", "title", [
        ["title", "標題延續"],
        ["push", "側推"],
        ["fade", "淡入"],
      ]),
      range("dur", "時間", 420, 150, 900, 10),
      range("dist", "內容位移", 20, 0, 60, 2, "px"),
      curve(),
    ],
  },
  {
    id: "press",
    name: "按下去的回饋",
    where: "所有按鈕、路線列、圓牌、切換器",
    level: "建議",
    now: "按下去沒有任何反應，要等畫面換了才知道有按到。",
    next: "手指按下時微微縮小，放開彈回；路線列的箭頭往前移一點。",
    why: "成本最低，全站每一次點擊都受益。",
    risk: "幾乎沒有。只縮放被按的元素，不動卡片陰影。",
    def: "yes",
    params: [
      range("scale", "縮小到", 95, 85, 100, 1, "%"),
      range("down", "按下時間", 90, 0, 250, 10),
      range("up", "放開時間", 320, 80, 700, 10),
      range("nudge", "箭頭前移", 4, 0, 12, 1, "px"),
      curve("spring"),
    ],
  },
  {
    id: "count",
    name: "倒數數字換字",
    where: "圓牌下的 4'、幾分後進站、下一班",
    level: "建議",
    now: "數字瞬間換掉，容易沒注意到已經更新。",
    next: "只有變動的那一位往上滾一格，沒變的字不動。",
    why: "表示資料是活的，而且對應真的發生的事：過了一分鐘。",
    risk: "每分鐘只動一次。導入時要做成共用的數字元件。",
    def: "yes",
    params: [
      choice("style", "方式", "roll", [
        ["roll", "滾動"],
        ["fade", "淡化"],
      ]),
      range("dur", "時間", 380, 120, 900, 10),
      range("dist", "滾動距離", 70, 20, 120, 5, "%"),
      curve(),
    ],
  },
  {
    id: "fold",
    name: "展開更早的班次",
    where: "路線頁、班表頁的「更早的 N 個小時」",
    level: "建議",
    now: "內容一次蹦出來，下面整塊瞬間往下跳。",
    next: "清單由上往下打開，每小時依序浮現，下面的內容平順讓位。",
    why: "展開時容易跟丟原本在看的那一行。",
    risk: "動的是一小塊區域的高度，內容很少，效能沒有問題。",
    def: "yes",
    params: [range("dur", "時間", 340, 120, 800, 10), range("stagger", "每列間隔", 28, 0, 90, 2), curve()],
  },
  {
    id: "day",
    name: "切換平日、假日",
    where: "班表與規定頁",
    level: "建議",
    now: "整頁內容直接換，1 路卡片突然消失，下面全部上跳。",
    next: "留著的卡片滑到新位置，1 路卡片淡出，卡片裡的班次交叉淡化。",
    why: "看得出差別在哪：假日少了 1 路，其他路線只是換班表。",
    risk: "用 View Transitions，舊版瀏覽器維持直接切換。",
    def: "yes",
    params: [
      choice("style", "方式", "move", [
        ["move", "卡片讓位"],
        ["fade", "只淡化"],
      ]),
      range("dur", "時間", 420, 150, 900, 10),
      curve(),
    ],
  },
  {
    id: "dir",
    name: "切換去程、返程",
    where: "首頁路線圖、路線頁",
    level: "可考慮",
    now: "選取塊會滑，但內容直接換。這是你先前定的做法。",
    next: "內容往切換的方向小幅滑換，卡片外框不動，站數不同時高度平順改變。",
    why: "兩張圖長得很像，直接換有時看不出已經換了。",
    risk: "和先前「直接換頁」的決定不同，所以預設先不導入。",
    def: "maybe",
    params: [
      choice("style", "方式", "slide", [
        ["slide", "滑換"],
        ["fade", "淡化"],
      ]),
      range("dur", "時間", 340, 120, 800, 10),
      range("dist", "滑動距離", 12, 0, 16, 1, "px"),
      curve(),
    ],
  },
  {
    id: "intro",
    name: "打開網站的進場",
    where: "首頁，只在第一次載入播一次",
    level: "可考慮",
    now: "畫面直接出現。",
    next: "三條路線從行政大樓往下長出來，站點依序點亮，最後車才出現。",
    why: "順便教人這張圖怎麼讀：每條直線是一條路線。",
    risk: "趕車的人每次打開都要等，總長不要超過 0.8 秒。",
    def: "maybe",
    params: [
      choice("style", "方式", "rail", [
        ["rail", "路線長出"],
        ["rise", "卡片浮現"],
      ]),
      range("dur", "時間", 320, 150, 1000, 10),
      range("stagger", "每站間隔", 24, 0, 100, 2),
      range("routes", "每條路線間隔", 40, 0, 250, 10),
      curve(),
    ],
  },
  {
    id: "guide",
    name: "介紹頁換卡",
    where: "第一次打開的三張介紹",
    level: "可考慮",
    now: "舊的一張瞬間消失，新的一張淡入。",
    next: "舊的往左離開、新的從右邊接上，和下面的頁碼點同方向。",
    why: "看得出是一張接一張，還有下一張。",
    risk: "每個人只會看到一次，效益有限。",
    def: "maybe",
    params: [range("dur", "時間", 420, 150, 900, 10), range("dist", "滑動距離", 48, 0, 160, 4, "px"), curve()],
  },
  {
    id: "here",
    name: "標出離你最近的站",
    where: "首頁路線圖，定位成功後",
    level: "可考慮",
    now: "淡綠底和箭頭突然出現。",
    next: "箭頭落在站名旁，淡綠底從箭頭往右展開。",
    why: "定位常晚幾秒才到，這時人已經在看圖，突然出現容易被當成閃一下。",
    risk: "只有開了定位的人看得到。",
    def: "maybe",
    params: [range("dur", "時間", 460, 150, 1000, 10), range("drop", "箭頭落下", 14, 0, 40, 1, "px"), curve("spring")],
  },
  {
    id: "notice",
    name: "抓不到位置的提示",
    where: "首頁、路線頁上方的提示卡",
    level: "效益較低",
    now: "提示突然插進來，下面整塊往下跳；恢復時又跳回去。",
    next: "下面的內容先平順讓位，提示再淡入；恢復時反過來。",
    why: "避免正要點的按鈕突然跑掉。",
    risk: "很少發生，可以最後再做。",
    def: "no",
    params: [range("dur", "時間", 380, 120, 900, 10), curve()],
  },
];

/** 評估過、不建議加動畫的地方 */
export const SKIPPED: [string, string][] = [
  ["公車三種狀態", "已經定案並上線，這次不動。"],
  ["停靠中持續閃動", "循環動畫會一直搶注意力，你先前也已拿掉。"],
  ["往下捲才浮現", "班表是查資料用的，浮現只會讓人多等。"],
  ["切換深色、淺色", "跟著系統走，很少在看的當下切換。"],
  ["寬螢幕側邊欄", "選取塊可以比照切換器滑動，等手機版定案再做。"],
];

export type Config = Record<Id, { decision: Decision; p: Values }>;
export const defaults = (): Config =>
  Object.fromEntries(ITEMS.map((it) => [it.id, { decision: it.def, p: Object.fromEntries(it.params.map((x) => [x.key, x.def])) }])) as Config;

const KEY = "sbp.motionlab";
export function loadConfig(): Config {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Config>;
    for (const it of ITEMS) {
      const s = saved[it.id];
      if (s) base[it.id] = { decision: s.decision ?? it.def, p: { ...base[it.id].p, ...s.p } };
    }
  } catch {
    /* 沒有儲存空間就用預設值 */
  }
  return base;
}
export function saveConfig(c: Config) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* 同上 */
  }
}

/** 外殼 → 手機畫面 */
export type ToFrame =
  | { lab: 1; t: "cfg"; cfg: Config; sel: Id; speed: number; on: boolean; dark: boolean }
  | { lab: 1; t: "play"; id: Id }
  | { lab: 1; t: "show"; id: Id };
/** 手機畫面 → 外殼 */
export type ToShell = { lab: 1; t: "ready" } | { lab: 1; t: "playing"; on: boolean };
