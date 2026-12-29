# 校車在哪裡？

政大校園公車 1、2、3 路的即時位置、下一班發車、排隊位置，以及平日／假日與寒假班表、乘車規定。

網站：https://shuttdule.nccusa.tw/

政大學生會 NCCUSA 製作，Design by Open NCCU。

## 技術

React 19、Tailwind CSS v4、Vite。`npm run build` 只輸出正式頁：程式與樣式都在 `index.html`，字型另放 `fonts/`。沒有後端，即時位置由瀏覽器直接讀公開資料。

## 使用

```bash
npm install
npm run dev      # 本機預覽
npm run check    # 型別檢查、lint、測試
npm run motion   # 動畫檢查：每個操作、互相打斷、亂按，用手機模擬逐格看（要有 Chrome）
npm run build    # 產生 dist/
```

## 部署

這個程式庫是私人的，網站放在公開庫 [nccusa/shuttdule-site](https://github.com/nccusa/shuttdule-site)，那裡只有密碼頁、加密檔、字型和圖示。

推到 `main` 後，`.github/workflows/deploy.yml` 會先跑 `npm run check`，通過才建置、上鎖，再由 `scripts/publish.sh` 推到公開庫，由那邊的 GitHub Pages 提供網站。公開庫每次都整個蓋掉，不留舊版；不要直接改那裡的檔案。PR 由 `check.yml` 做同樣的檢查，另外跑 `npm run motion`。

推到公開庫用的是 `PUBLISH_TOKEN`：只能寫入公開庫的 fine-grained token（Contents: Read and write），放在這個程式庫的 Settings → Secrets and variables → Actions。到期後部署會失敗，換一個新的就好。

`dist/` 是純靜態檔案，可以放到任何主機。`vite-plugins.ts` 會在建置時替正式頁加上內容安全政策（CSP），**加新的外部服務時要一起改那裡的 `POLICY`**，否則瀏覽器會擋下；標籤上的 `style="…"` 也會被擋，樣式用 class 或 React 的 `style`。

## 密碼

正式站要輸入密碼才能打開。部署時 `vite-lock.ts` 用 AES-256-GCM 把整頁加密成 `page.bin`，首頁換成 `lock.html`，輸入密碼後在瀏覽器裡解密；同一個瀏覽器只要輸入一次。

- 密碼放在 GitHub 的 Settings → Secrets and variables → Actions，名稱 `SITE_PASSWORD`，至少 8 個字，分大小寫。沒設定就不會部署。
- 換密碼：改掉 `SITE_PASSWORD`，再到 Actions 手動執行一次 Deploy。所有人都要輸入新密碼。
- 本機看上鎖的樣子：`SITE_PASSWORD=至少八個字 npm run build && npm run preview`。平常的 `npm run dev`、`npm run build` 不上鎖。
- 拿到密碼的人都看得到全部內容，沒辦法只取消某一個人；要收回就換密碼。

## 畫面

| 網址 | 內容 |
|---|---|
| `#`（首頁） | 站點路線圖、三條路線摘要；寬螢幕右欄是選取路線 |
| `#route-1`、`#route-2`、`#route-3` | 一條路線的即時位置與班表 |
| `#info`（`#ride` 直接捲到乘車規定） | 班表與規定、定位與隱私、資料來源 |

開發與測試頁不上正式網站，用 `npm run dev` 後開 `http://localhost:5173/` 加檔名：

| 檔案 | 內容 |
|---|---|
| `admin.html` | 開發用檢視：即時資料怎麼判斷成畫面 |
| `ui.html` | 元件庫：`src/components/ui/` 的每個元件，淺色與深色並排 |
| `preview.html` | 動畫測試：iPhone 15 外框裡跑正式頁的程式，逐段重播、放慢，淺色與深色並排。資料是假的（`src/preview/world.ts`），動畫清單在 `src/preview/scenes.ts` |
| `motion-check.html` | 動畫自動檢查用的頁面，由 `npm run motion` 開啟 |

## 即時位置

判斷規則、時效與抓取時段見 [docs/bus-position-logic.md](docs/bus-position-logic.md)。總務處更改路線或站點時，要同步更新 `src/live.ts` 的 `STOP` 對照表（測試會檢查站名是否對得上）。

## 中英雙語

第一次打開依瀏覽器語言（中文以外都顯示英文），右上角（寬螢幕在側邊欄底部）可切換。切換一次只影響這次打開；連續兩次打開都切到同一種，就記在這台裝置，下次直接用它打開（切回來也一樣要兩次）。分享英文版用 `?lang=en`，中文版用 `?lang=zh`，只影響那一次。

- 介面文字在用到的地方寫 `tr("中文", "English")`，兩種一起改。
- 站名與 `src/data.ts` 班表文字的英文在 `src/i18n.ts`；改班表時漏了翻譯，測試會失敗。
- 英文站名照總務處英文版校車公告的寫法。
- 後台、測試頁、測試面板只有中文。

## 每學期、每學年要更新的資料

都在 `src/data.ts`：

- **班表**（每學期）：`BUS_DATA`（發車時刻）、`INFO`／`INFO_WK`（班表卡）、`SOURCE_URL`、`SEMESTER`。
- **國定假日**（每學年）：`HOLIDAYS`、`HOLIDAYS_UNTIL`，依政大行事曆。
- **寒假與春節停駛**（每次公告）：`WINTER`、`SUSPENDED`（日期）、`WINTER_ALL`、`WINTER_YELLOW`（時刻，黃底是 2 路）、`WINTER_SOURCE_URL`。網站依日期自動換上、換回，不必在當天改。暑假還沒有做。

## 檔案

- `src/data.ts`：班表、路線、國定假日
- `src/i18n.ts`：語言切換、英文站名與班表文字
- `src/logic.ts`：下一班、尖離峰、排隊位置、臺北時間、抓取時段
- `src/live.ts`：抓取與篩選公開資料
- `src/analytics.ts`：流量統計（GA4），評估 ID 填在 `GA_ID`，留空就不載入
- `src/geo.ts`：站牌座標、最近的站、定位偏好
- `src/components/bus/vehicles.ts`：車輛模型，所有畫面共用
- `src/components/bus/`、`src/screens/`：元件與頁面
- `src/styles.css`：設計 token；規範見 `DESIGN.md`
