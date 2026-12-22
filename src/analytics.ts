// 流量統計（Google Analytics 4）：只送「看了哪個畫面」，不送座標、不開廣告功能。
//
// 站內換畫面只改網址 hash，GA 的報表看不到 # 後面，所以每個畫面自己送一次 page_view，
// 並把網址換成看得懂的路徑（/SBP-beta/route-1）。
// GA 後台的「加強型評估 → 網頁瀏覽 → 根據瀏覽器記錄事件判定的網頁變更」要關掉，否則會重複計算。

/** GA4 評估 ID（G-XXXXXXXXXX）。這是公開資訊，不是金鑰；留空就完全不載入 GA */
export const GA_ID: string = "";

const SITE = { host: "rnccu.github.io", base: "/SBP-beta/" };

const TITLES: Record<string, string> = {
  home: "首頁",
  "route-1": "政大一路",
  "route-2": "政大二路",
  "route-3": "政大三路",
  info: "班表與規定",
  guide: "使用說明",
};

type Loc = Pick<Location, "hostname" | "origin" | "search">;

/** 只統計正式網站；本機、預覽與測試模式（?test）不算 */
export function shouldTrack(id: string, loc: Loc) {
  return /^G-[A-Z0-9]+$/.test(id) && loc.hostname === SITE.host && !new URLSearchParams(loc.search).has("test");
}

/** 送給 GA 的網址；只保留 utm_ 參數（分享連結的來源），其他參數不送 */
export function pageUrl(page: string, loc: Loc, withCampaign: boolean) {
  const url = new URL(SITE.base + (page === "home" ? "" : page), loc.origin);
  if (withCampaign) {
    for (const [k, v] of new URLSearchParams(loc.search)) if (k.startsWith("utm_")) url.searchParams.append(k, v);
  }
  return url.href;
}

type W = Window & { dataLayer?: unknown[] };

function gtag(..._args: unknown[]) {
  // gtag.js 只認 arguments 物件，推一般陣列進去會被忽略
  // eslint-disable-next-line prefer-rest-params
  ((window as W).dataLayer ??= []).push(arguments);
}

function load() {
  gtag("js", new Date());
  gtag("config", GA_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.append(s);
}

let last: { page: string; url: string } | undefined;

/** 畫面換了就叫一次；同一個畫面連續叫不會重複送 */
export function trackPage(page: string) {
  if (!shouldTrack(GA_ID, location) || last?.page === page) return;
  const url = pageUrl(page, location, !last);
  // 用 set：之後 GA 自動送的事件（停留時間等）也歸在這個畫面
  gtag("set", { page_location: url, page_title: TITLES[page] ?? page, page_referrer: last?.url ?? document.referrer });
  if (!last) load();
  gtag("event", "page_view");
  last = { page, url };
}
