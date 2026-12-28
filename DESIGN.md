# 校車在哪裡？：設計規範

採用 Figma「Open NCCU iOS」風格。識別色是藍色（2026-12-22 起，取代 Figma iOS 稿的綠色）。所有 token 定義在 `src/styles.css`：灰階用 `--figma-*`，識別色以用途命名，元件不寫死色碼。改版前的政大品牌識別版規範在 git 歷史裡（`39058ad` 以前的 `DESIGN.md`）。

## 給誰、做什麼

站在站牌前等車的師生，掏出手機要知道：車在哪、下一班幾點、排左邊還是右邊。

## Figma token

### 顏色

主色取自 Figma「Open NCCU Web」色彩系統（MN979U4UQLdXc8RNbK0odU，6529:417）的 #2663EC，其他藍由它調出：色相（OKLCH）從 263° 隨變淺移到 254°，放在一起是同一個藍。Figma 的 #8FCBF5 色相 240°、偏青，不用。三階各有一種意思，不混用：

| 用途 | 變數 | 淺色 | 深色 | 工具類 |
|---|---|---|---|---|
| 藍 1：「停靠中」「進站中」膠囊、下一班、主按鈕 | `--primary` | #2663EC | #2663EC | `bg-primary` |
| 藍 1 上的字（對比 4.5:1） | `--on-primary` | #F0F0F0 | #F0F0F0 | `text-on-primary` |
| 強調字與圖示、焦點框：選中的方向、定位 | `--accent-text` | #2663EC | #91C1FD | `text-accent-text` |
| 藍 2：路線圖上的車（停靠點、行駛中的線） | `--vehicle` | #2663EC | #4F90F5 | `bg-vehicle` |
| 藍 3：預計抵達的下一站、有車的路線圓牌、離你最近的站 | `--next` | #91C1FD | #285497 | `bg-next` |
| 標籤：班距／幾分後發車 | `--tag-frequency`／`--tag-eta` | #91C1FD 25%／50% | #91C1FD 15%／25% | `bg-tag-frequency`／`bg-tag-eta` |

- 深色底上的藍字一律用 `accent-text`；`primary` 在深色卡片上只有 2.6:1，只能當實心底。
- 光暈、內陰影、停靠點的顏色也是同一組變數（`--primary-glow`、`--vehicle-hi` 等）。換色只改 `styles.css` 這一組。

灰階與其他：

| Token | 淺色 | 深色 | 工具類 | 對應語意 |
|---|---|---|---|---|
| surface | #F0F0F0 | #303030 | `bg-surface` | 卡片；淺色頁面底色相同，深色頁面是 #232323 |
| text-primary | #3E3E3E | #F0F0F0 | `text-text-primary` | foreground、標籤字、藍 3 上的字 |
| text-secondary | #686868 | #B4B4B4 | `text-text-secondary` | 次要文字、切換器未選的項目 |
| text-tertiary | #6B6B6B | #9A9A9A | `text-text-tertiary` | 已過的班次、末班已過、小時標示（Figma 是 #AEAEAE，對比不足） |
| placeholder | #CCCCCC | #4A4A4A | `bg-placeholder` | border、未到的頁點，不當文字色 |
| neutral01 | #616161 | #A5A5A5 | `text-neutral-01` | 頁首標題、圖示按鈕 |
| neutral02 | #AEAEB2 | #6C6C70 | `border-neutral-02` | 框線，不當文字色 |
| error | #D76264 | #D76264 | `text-error` | 目前沒有用到 |

文字對比至少 4.5:1，淺色與深色都要量。深色模式跟隨系統設定（`src/theme.ts`）。

### 圓角

| Token | 值 | 工具類 |
|---|---|---|
| full | 100px | `rounded-full` |
| card | 20px，連續曲線 31px | `numo-card`、`smooth-card` |
| rail | 18px，連續曲線 28px | `smooth-rail` |
| menu | 16px | `rounded-menu` |
| special | 36px | `rounded-special` |
| sheet-top | 34px | `rounded-t-sheet-top` |
| sheet-bottom | 58px | `rounded-b-sheet-bottom` |

看得到的圓角矩形用連續曲線：`corner-shape: superellipse(1.75)`，半徑放大 1.55 倍；不支援的瀏覽器維持原本的圓角。膠囊與圓鈕維持半圓，不套連續曲線。

### 陰影

| Token | 值 | 工具類 |
|---|---|---|
| normal | 0 2px 10px -2px #00000040 | `shadow-normal` |
| cta | 2px 4px 10px -4px #00000033 | `shadow-cta` |
| popup | 0 5px 50px -5px #68686840 | `shadow-popup` |
| numo（新擬態） | 7px 6px 7px -6px #00000014, 6px 6px 18px -14px #8787874D, -5px -5px 15px 0 #FCFCFC | `shadow-numo` |
| crater（內凹） | inset 2px 2px 5px -2px #00000040, inset -1px -1px 4px 0 #FFFFFFCC | `shadow-crater` |
| segment（切換器與側欄的選取塊，不加框線） | 0 5px 12px #00000014, inset 2px 2px 3px #FFFFFFBF | `shadow-segment` |
| glass | 0 2px 15px -3px #00000033 ＋ backdrop-filter: blur(15px) | `glass` |

### 字體與字級

- 中文 Noto Sans TC、英數 Outfit（`font-sans`，標題與內文同一組）

| Token | 規格 | 工具類 |
|---|---|---|
| Title 3 | 700 · 16 / 1.5 | `text-title3` |
| Body 1 | 400 · 16 / 1.5（內文預設） | `text-body1` |
| Body 2 | 400 · 14 / 1.5 | `text-body2` |

### 元件庫（`src/components/ui/`）

按鈕、連結、卡片、標籤只在這裡定義，畫面和 `components/bus/` 一律 `import { … } from "@/components/ui"`，不自己寫 `<button>`、`<a>` 或卡片樣式（`styles.test.ts` 會擋）。要調整外觀就改元件或 `styles.css` 的對應變數，全站一起變。`npm run dev` 開 `ui.html` 可以看到所有元件的淺色與深色。

| 元件 | 用在 | 外觀在 `styles.css` |
|---|---|---|
| `Button size="cta"` | 一個畫面最主要的動作：下一步、允許定位、先不要 | `btn-cta`、`btn-cta-primary／secondary`、`--sh-cta-*` |
| `Button`（md）、`IconButton` | 其他動作：略過、開啟定位、返回、資訊、切換語言；都是 40px 高 | `btn-md`、`btn-icon`、`btn-primary／secondary`、`--sh-button*` |
| `TextButton`、`ExternalLink` | 內文裡的小動作、外部連結 | `text-link` |
| `LinkArea`、`CardLink` | 整塊可點的列、圓牌；整張可點的卡片 | — |
| `Card`、`CardTitle`、`Divider`、`Well`、`FoldSummary` | 卡片、標題、分隔線、內凹框、收合列 | `numo-card`、`numo-divider`、`--sh-crater` |
| `SegmentedControl` | 去程／返程、平日／假日 | `--sh-segment*` |
| `RouteBadge`、`Tag`、`TimeChip` | 路線圓牌、資訊標籤、班表時刻（只顯示資訊，不是按鈕） | `--sh-tag*` |

按鈕照 Figma Open NCCU Web「Button Base」（5939:23748），綠換成藍：沒有框線，外圍是很淡的藍色微光，立體感在內緣（左上亮、右下暗），按下時內凹。

### 畫面與元件（依 Figma Open NCCU iOS「校園公車」）

| 畫面 | 網址 | Figma |
|---|---|---|
| 校園公車主畫面 | `#`（首頁） | campusBusHome 1:2623 |
| 路線即時動態 | `#route-1`、`#route-2`、`#route-3`（平日假日同一頁） | busRouteOne／Two／ThreeRealtime 1:2665、1:2683、1:2701 |
| 環線版測試頁 | `loop.html` | 用既有元件組成；環線本身不在 Figma |
| 班表與規定 | `#info`（`#ride` 捲到乘車規定） | 由 busRouteInfo 1:1713 組成 |

元件在 `src/components/bus/`，檔名對應 Figma 元件：BusNavigationHeader、BusRouteList（realtimeBusRow）、StationListWithProgress（含 busStatusBar、realtimeBusState、busRouteProgressWithState）、BusTypeIndicator、ArrivalStatus、BusRouteInfo、DepartureSchedule。路線軸上的車一律用 `BusMarker.tsx` 的 `Cars`，首頁、路線頁、介紹頁的動畫相同。

停靠藍點（`BusMarker.tsx` 的 `StopGlow`）照 Figma realtimeBusState「Location=station, Status=in」畫（藍點用 CSS 陰影，不用 SVG 濾鏡，手機放大才不會有鋸齒）：`--vehicle` 藍點帶新擬態陰影，外圈是兩層白→藍的半透明柔光（不是實線外框）；到站擴散（`Ripple.ts`）也用同樣的柔光。首頁站距小，停靠中的車旁邊那段若有行駛中的車，停靠短條那一側不畫，避免兩段疊出接縫。藍條整趟是同一截：長度固定 34px（Figma 停靠是 36）、只往前移動，不在途中改長短；位置對齊螢幕像素。

車的標示和站名的間距只有一個值：`BusTypeIndicator.tsx` 的 `TAG_GAP`（10px）。站名的起點以最寬的標籤（3 台以上「×N」）計算，每一列對齊，台數改變時站名不動；路線頁（手機、寬版）與環線共用。

和 Figma 不同的地方：軸線欄由 63 加寬到 74，放得下多台車的標籤；識別色由綠改藍；切換器未選的字、標籤字與淺灰字加深，讓對比到 4.5:1。

Figma 有、本版不做：我的動線（個人課表卡）、鬧鐘提醒、即時動態回報（擁擠度）、登入。

## 英文版

- 站名較長：手機上可折成兩行（窄手機的首頁最多三行），字級 13～14px；中文版的排版不變。
- 方向切換器只寫 Uphill／Downhill，路線頁也一樣，終點站名放不下。
- 語言按鈕寫換過去的那一種（EN／中），看不懂目前語言的人也認得。

## 動畫

每個會動的東西都要答得出三件事：發生了什麼、從哪來、往哪去。答不出來就不要動。

- 同一個東西從頭到尾是同一個元素，用移動和變形換狀態，不是拿掉再放一個新的。
- 知道去向就往那裡走；不知道（訊號中斷）就原地淡出，不演成開走。
- 資訊不等動畫：旁白立刻更新，畫面上的文字最多晚 0.24 秒。
- 隨時能被打斷，從當下接著走，不鎖操作。
- 時間與曲線只在 `time.ts` 定義。車的各種事件見 [docs/bus-position-logic.md](docs/bus-position-logic.md) 第 8 節。

## 操作過渡

全站的過渡共用同一套規則，不為單一操作另寫一套。改任何一個動畫之後都要跑 `npm run motion`（見下面「自動檢查」）。系統開啟「減少動態效果」時一律直接切換。

### 共同規則

- 前後都在的東西從舊位置移到新位置，不淡出淡入；只在新畫面的才淡入；只在舊畫面的淡出，不留殘影，也不會一格之間冒出來或不見。
- 被打斷時，從畫面現在的樣子接著走，不先跳到終點。同一種操作接手；不同的操作排隊，等前一個走完（最多 0.5 秒）。
- 換內容的時刻看時鐘，不掛在某個元素的動畫上：那個元素不見了，內容照樣換完。
- 演完一次收乾淨：樣式、動畫、暫時的元素都不留。
- 淡入要寫明終點（有測試擋）。沒寫的話，Safari 遇到外層換顏色時，字會停在快看不見的樣子；Chrome 不會，所以只看 Chrome 發現不了。
- 只動 `transform` 與 `opacity`。不複製畫面、不逐格改高度、不在動的東西上用背景模糊。
- 頁面任何時候都不能比螢幕寬。iPhone 的 Safari 一發現就把整個畫面縮小來容納（2026-12-25 實機錄影）。推到畫面外的東西一定要在 `data-stage` 裡面，它的 `overflow-x: clip` 會擋下；`index.html` 的 `minimum-scale=1` 是第二道。

### 時間

全站只有四個時間，寫在 `src/components/bus/time.ts` 的 `TIME`（`styles.css` 有同一組變數），其他地方不自己寫數字（有測試擋）。每個操作怎麼用這四個時間，集中在 `moves.ts` 的 `MOTION`。

| 名稱 | 時間 | 用在 |
| --- | --- | --- |
| `tap` | 100 ms | 按下去的回饋 |
| `fade` | 250 ms | 留在原地的變化：淡入淡出、換色、換字、放開彈回 |
| `move` | 500 ms | 換位置，和公車離站、到站的長出與擴散 |
| `page` | 750 ms | 整頁推進、推出 |

整頁走的距離（手機上 417 px）是切換器選取塊（173 px）的 2.4 倍。曲線一樣、時間也一樣的話，加速度會是 2.4 倍，看起來太快（Sami 2026-12-28）。加速度和距離成正比、和時間平方成反比，所以時間要乘 √2.4 ≈ 1.5。

換位置用 `GLIDE`（慢起步、慢停）；會彈一下的用 `SPRING`。要試別的時間：`npm run dev` 開 `preview.html`，左邊有四個時間的拉桿。

### 換頁（`stage.ts`）

- 每一頁是一層，照走過的順序往上疊。去新的一頁：從右邊整頁推進來，原本那一頁往左讓。往回走：反過來推出去。往前還是往回，看的是瀏覽器的上一頁紀錄（`history.state`），不是哪一頁比較重要。首頁、路線頁、班表與規定、使用說明都一樣。
- 走到一半按返回、再去別頁，每一層都從現在的位置往新的目標走。
- 走完、滑動的慣性也結束，才換手一次，之後再盯 0.6 秒（`src/momentum.ts`），因為 iPhone 的 Safari 會把剛設好的捲動位置改回去。去新的一頁從頂端開始，返回時回到離開時的位置。
- 疊著的頁用 `absolute`，不用 `fixed`：Safari 會把 `fixed` 裁在狀態列和網址列之間。
- 使用者用側滑返回時系統已經演過，不再播一次。寬螢幕由側邊欄換頁，內容只淡入、上移。

### 頁內的操作（`scene.ts`、`transitions.ts`）

- 切換去程、返程：選取塊、路線軸、你所在的站、卡片下緣、下面的區塊從頭移到尾，用同一個時間與曲線；舊的站名與車在選取塊離開時退場，新的在它快到時進場。內容不能比選取塊先換完。
- 切換平日、假日：選取塊從頭走到尾，舊的卡片在前半退場，新的在後半進場。
- 切換中文、英文：按鈕的字立刻換；畫面上舊的字在前半淡出，新的在後半淡入。路線、站點、車、按鈕、卡片留在原地，因字的長短而移動的用移的。換到一半再按就換回來。
- 展開更早的班次：下方讓位，讓到哪一列，那一列才淡入。收起是同一段倒著走。
- 依資料出現、消失的東西：小標籤用 `Fade.tsx`；膠囊換字新舊疊在同一格交叉淡化。「抓不到即時位置」的提示直接出現、消失，不做過渡（2026-12-22 決定）。
- 會滾動的數字在 `Digits.tsx`。
- 公車只在離站、到站時跑影格，演完就停；藏起來的頁面不演。
- 首頁開定位時，先等位置決定去程或返程再畫（最多 0.9 秒）；等不到就用上次看的方向，之後位置才到也不在使用者眼前換，只在切換器標出建議的方向。

### 自動檢查（`npm run motion`）

用手機模擬把每個畫面、每個操作各做一次，再讓每個操作在五個時間點被另一個操作打斷，加上固定種子的亂按，逐格檢查五條規則（`src/check/rules.ts`）：

| 規則 | 內容 |
| --- | --- |
| 版面 | 畫面寬度、縮放、文件寬度永遠不變 |
| 連續 | 看得到的東西一格之間不能跳到別的位置 |
| 出沒 | 字不能突然冒出來或消失 |
| 殘留 | 演完不留樣式、動畫、不能按的區塊 |
| 結果 | 不管怎麼打斷，最後的畫面和慢慢做的一樣 |

- 只跑一部分：`npm run motion -- '^home second'`。加新的操作時，把它加進 `src/check/cases.ts`。
- 它用 Chromium 的手機模擬。iPhone 上狀態列與網址列的裁切、慣性滑動模擬不出來，仍以實機錄影為準。

## 環線路線圖（測試中，`loop.html`）

一條路線畫成一圈，去程、返程同時看得到。只有環線本身（`LoopMap.tsx`、計算在 `loop.ts`）是新的，其餘都用既有元件：

| 畫面上的東西 | 用的元件 |
|---|---|
| 三條路線的切換 | SegmentedControl，按下直接換頁（不滑動） |
| 站點 | StationListWithProgress 的 StopDot；站距窄時縮成 14px（Figma StationDot） |
| 車 | StopGlow 放大到 24px，裡面放公車圖示 |
| 狀態 | ArrivalSlot 三態：停靠中（車在站）／將進站（車正開往，淡藍）；在路上的那段由藍線表示 |
| 一列 | 列高 58、numo-divider，同 Figma StationRow；列距由 80 縮成 64，九站的 2 路才能一個畫面看完 |

- 藍 1 線：車剛走過的路，連回離開的站。藍 2 線：車接下來要走的路，畫到這個方向的終點；停在折返站時改往返程長出去。
- 去程、返程的同名站共用一列，站名下方寫車往哪裡開。兩個方向都有車時，顯示比較急的那一個。
- 返程的車占用行政大樓的膠囊時，發車時間改寫在站名下方，不會看不到。

## 標誌

網站標誌是藍底（#2663EC）白色公車：`src/assets/logo-buswhere.svg`（介紹頁；檔案只放圖形，陰影由 CSS 加，不要用 SVG 濾鏡，iPhone 會出現鋸齒）、`public/favicon.svg`、各尺寸 App 圖示與 `og-image.png`。換圖時把 HTML 與 manifest 裡的 `?v=` 加一。

頁尾放政大學生會標誌（`src/assets/nccusa-logo-light.png`），旁邊標「政大學生會／NCCUSA」。不使用政大校徽與校名標準字。

## 選取與無障礙

- 整頁預設不可選取（`select-none`），像 App 一樣點按不會反白；「班表與規定」頁的內容文字（站名、時刻、說明）可以選取，方便複製；同一頁的按鈕、切換器、收合列（`styles.css` 統一處理）、卡片標題連結、「折返」標籤與路線圖欄首不可選取。
- 只給視覺看的符號對旁白隱藏，改用 `sr-only` 文字補上「下一班」「已過」「折返站」「另開新視窗」。
- 「沒有車」和「抓不到資料」要分得出來：抓不到時顯示說明（`LiveNotice`），旁白也不說「目前沒有車」。
- 方向與平日／假日切換器是單選群組：Tab 停在選中的項目，方向鍵切換。
- 清單加 `role="list"`，避免 Safari 在 `list-style: none` 時拿掉清單語意。
- 系統開啟「減少動態效果」時，車直接到位，不播脈動與光澤。
