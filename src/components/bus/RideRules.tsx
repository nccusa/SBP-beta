// 所有路線共通的乘車規定與資料來源。只在「班表與規定」頁完整列出；其他地方只連過來。
import { Fragment, type ReactNode } from "react";
import { INFO, SEMESTER, SOURCE_URL } from "@/data";
import { Phr } from "./Phr";
import { OpenDataCredit } from "./OpenDataCredit";

const RIDE: { k: string; body: ReactNode }[] = [
  {
    k: "收費",
    body: (
      <>
        <span className="block text-[30px] font-bold leading-tight text-text-primary tnum">2 元</span>
        <Phr text="教職員工憑證免費搭乘。" />
      </>
    ),
  },
  { k: "搭乘對象", body: <Phr text="本校學生、教職員工、退休人員及校友。目前暫不提供本校師生及教職員工以外之民眾搭乘。" /> },
  { k: "不可坐過折返站", body: <Phr text={`${INFO.map((i) => `${i.no} 路${i.turn}`).join("、")}。`} /> },
  {
    k: "停駛",
    body: (
      <ul className="grid list-none gap-1">
        <li><Phr text="天然災害（如颱風）地方政府宣布停班時，校園接駁公車停止行駛。" /></li>
        <li><Phr text="農曆春節假期暫停服務；寒暑假另行公告。" /></li>
      </ul>
    ),
  },
  { k: "補班日", body: <Phr text="遇行政院人事行政總處補行上班日，依平常上課日班表行駛。" /> },
];

/** 乘車規定卡：標題在卡片裡（班表與規定頁除了頁面標題，文字都收在卡片內） */
export function RideRules({ titleId }: { titleId?: string }) {
  return (
    <section aria-labelledby={titleId} className="numo-card grid scroll-mt-4 gap-3 px-5 py-5">
      <h2 id={titleId} className="text-title3 text-text-primary">乘車規定</h2>
      <dl className="grid gap-3">
        {RIDE.map((r, i) => (
          <Fragment key={r.k}>
            {i > 0 && <div aria-hidden="true" className="numo-divider" />}
            <div className="grid gap-1">
              <dt className="text-sm font-bold leading-[1.5] text-text-primary">{r.k}</dt>
              <dd className="text-sm leading-[1.5] text-text-secondary">{r.body}</dd>
            </div>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}

const link = "font-medium text-text-primary underline underline-offset-4";

/** 資料來源：班表、規定、即時位置、站牌座標，集中在一處 */
export function Sources() {
  return (
    <section aria-labelledby="sources-title" className="numo-card grid gap-2 px-5 py-5">
      <h2 id="sources-title" className="text-title3 text-text-primary">資料來源</h2>
      <ul role="list" className="grid gap-1 text-xs leading-[1.5] text-text-secondary">
        <li>
          班表與規定：
          <a className={link} href={SOURCE_URL} target="_blank" rel="noopener">
            總務處事務組公告（{SEMESTER}）<span className="sr-only">（另開新視窗）</span>
          </a>
        </li>
        <li>
          即時位置：
          <a className={link} href="https://data.taipei/" target="_blank" rel="noopener">
            臺北市公車動態資訊（開放資料）<span className="sr-only">（另開新視窗）</span>
          </a>
          ，約有 1 分鐘延遲，僅供參考。
        </li>
        <li>
          站牌位置：
          <a className={link} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
            © OpenStreetMap 貢獻者<span className="sr-only">（另開新視窗）</span>
          </a>
        </li>
        <OpenDataCredit />
      </ul>
    </section>
  );
}
