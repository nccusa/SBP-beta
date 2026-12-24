// 所有路線共通的乘車規定與資料來源。只在「班表與規定」頁完整列出；其他地方只連過來。
import { Fragment, type ReactNode } from "react";
import { INFO, SEMESTER, SOURCE_URL, WINTER_SOURCE_URL } from "@/data";
import { Card, CardTitle, Divider, ExternalLink } from "@/components/ui";
import { listSep, stopName, tr } from "@/i18n";
import { Phr } from "./Phr";
import { OpenDataCredit } from "./OpenDataCredit";

// 每次畫的時候才組，語言才會跟著換
const ride = (winter?: boolean): { k: string; body: ReactNode }[] => [
  {
    k: tr("收費", "Fare"),
    body: (
      <>
        <span className="block text-[30px] font-bold leading-tight text-text-primary tnum">{tr("2 元", "NT$2")}</span>
        {/* 寒假公告多列了退休人員與校友，學期公告只有教職員工（Sami 2026-12-24：寒假照寒假公告） */}
        <Phr text={winter ? tr("寒假期間，教職員工、退休人員及校友憑證免費搭乘。", "During winter break, free for faculty, staff, retirees and alumni with valid ID.") : tr("教職員工憑證免費搭乘。", "Free for faculty and staff with valid ID.")} />
      </>
    ),
  },
  { k: tr("搭乘對象", "Who can ride"), body: <Phr text={tr("本校學生、教職員工、退休人員及校友。目前暫不提供本校師生及教職員工以外之民眾搭乘。", "NCCU students, faculty, staff, retirees and alumni. The bus is currently not open to the general public.")} /> },
  { k: tr("不可坐過折返站", "Get off at the last stop uphill"), body: <Phr text={INFO.map((i) => tr(`${i.no} 路${i.turn}`, `Route ${i.no}: ${stopName(i.turn)}`)).join(listSep()) + tr("。", ".")} /> },
  {
    k: tr("停駛", "Service suspensions"),
    body: (
      <ul className="grid list-none gap-1">
        <li><Phr text={tr("天然災害（如颱風）地方政府宣布停班時，校園接駁公車停止行駛。", "No service when the local government closes offices because of a natural disaster, such as a typhoon.")} /></li>
        <li><Phr text={tr("農曆春節假期暫停服務；寒暑假另行公告。", "No service during the Lunar New Year holidays. Winter and summer break schedules are announced separately.")} /></li>
      </ul>
    ),
  },
  { k: tr("補班日", "Make-up workdays"), body: <Phr text={tr("遇行政院人事行政總處補行上班日，依平常上課日班表行駛。", "On make-up workdays set by the government, buses follow the regular weekday timetable.")} /> },
];

/** winter：正在看寒假班表。
 * 乘車規定卡：標題在卡片裡（班表與規定頁除了頁面標題，文字都收在卡片內） */
export function RideRules({ titleId, winter }: { titleId?: string; winter?: boolean }) {
  return (
    <Card as="section" pad="md" aria-labelledby={titleId} className="grid scroll-mt-4 gap-3">
      <CardTitle id={titleId}>{tr("乘車規定", "Riding rules")}</CardTitle>
      <dl className="grid gap-3">
        {ride(winter).map((r, i) => (
          <Fragment key={r.k}>
            {i > 0 && <Divider />}
            <div className="grid gap-1">
              <dt className="text-sm font-bold leading-[1.5] text-text-primary">{r.k}</dt>
              <dd className="text-sm leading-[1.5] text-text-secondary">{r.body}</dd>
            </div>
          </Fragment>
        ))}
      </dl>
    </Card>
  );
}

/** 資料來源：班表、規定、即時位置、站牌座標，集中在一處 */
export function Sources({ winter }: { winter?: boolean }) {
  return (
    <Card as="section" pad="md" aria-labelledby="sources-title" className="grid gap-2">
      <CardTitle id="sources-title">{tr("資料來源", "Sources")}</CardTitle>
      <ul role="list" className="grid gap-1 text-xs leading-[1.5] text-text-secondary">
        <li>
          {tr("班表與規定：", "Timetable and rules: ")}
          <ExternalLink href={SOURCE_URL}>
            {tr(`總務處事務組公告（${SEMESTER}）`, `Office of General Affairs notice (${SEMESTER}, in Chinese)`)}
          </ExternalLink>
        </li>
        {winter && (
          <li>
            {tr("寒假班表：", "Winter break timetable: ")}
            <ExternalLink href={WINTER_SOURCE_URL}>
              {tr("總務處事務組公告（2026-12-18）", "Office of General Affairs notice (2026-12-18, in Chinese)")}
            </ExternalLink>
          </li>
        )}
        <li>
          {tr("即時位置：", "Live positions: ")}
          <ExternalLink href="https://data.taipei/">
            {tr("臺北市公車動態資訊（開放資料）", "Taipei City bus open data")}
          </ExternalLink>
          {tr("，約有 1 分鐘延遲，僅供參考。", ". About 1 minute behind; for reference only.")}
        </li>
        <li>
          {tr("站牌位置：", "Stop locations: ")}
          <ExternalLink href="https://www.openstreetmap.org/copyright">
            {tr("© OpenStreetMap 貢獻者", "© OpenStreetMap contributors")}
          </ExternalLink>
        </li>
        <OpenDataCredit />
      </ul>
    </Card>
  );
}
