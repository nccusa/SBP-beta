// 把 components/ui 的每一個元件排出來，左淺色、右深色。改了元件或 styles.css 先看這一頁。
import { Info, LocateFixed } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Card, CardTitle, Divider, ExternalLink, FoldSummary, IconButton, LinkArea, RouteBadge, SegmentedControl, Tag, TagRow, TextButton, TimeChip, Well } from "@/components/ui";

const none = () => {};

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-xs font-bold text-text-secondary">{name}</h2>
      {children}
    </section>
  );
}

function Panel() {
  const [day, setDay] = useState("a");
  return (
    <div className="grid content-start gap-8 bg-background p-6 text-foreground">
      <Group name="Button size=cta">
        <Button size="cta" tone="primary" icon={<LocateFixed className="size-5" aria-hidden="true" />} onClick={none}>允許定位</Button>
        <Button size="cta" onClick={none}>先不要</Button>
      </Group>
      <Group name="Button size=md・IconButton・TextButton">
        <div className="flex flex-wrap items-center gap-4">
          <Button tone="primary" onClick={none}>主要</Button>
          <Button onClick={none}>略過</Button>
          <IconButton label="語言" onClick={none}>EN</IconButton>
          <IconButton label="資訊" onClick={none}><Info className="size-5" aria-hidden="true" /></IconButton>
          <TextButton onClick={none}>重新看使用說明</TextButton>
        </div>
      </Group>
      <Group name="SegmentedControl">
        <SegmentedControl label="班表" value={day} onChange={setDay} options={[{ value: "a", label: "平日" }, { value: "b", label: "假日" }]} />
      </Group>
      <Group name="Card・CardTitle・Divider・Well・FoldSummary・ExternalLink">
        <Card pad="md" className="grid gap-3 text-sm text-text-secondary">
          <CardTitle>卡片標題</CardTitle>
          <Well className="px-4 py-3">內凹框</Well>
          <Divider />
          <details className="group">
            <FoldSummary onClick={none}>收合列</FoldSummary>
            展開的內容
          </details>
          <p>內文與 <ExternalLink href="https://data.taipei/">外部連結</ExternalLink></p>
        </Card>
      </Group>
      <Group name="RouteBadge・Tag・TimeChip">
        <div className="flex items-center gap-3">
          <LinkArea href="#" className="rounded-full"><RouteBadge no="1" live /></LinkArea>
          <RouteBadge no="2" />
          <RouteBadge no="3" off size="sm" />
          <Tag small>折返</Tag>
        </div>
        <TagRow>
          <Tag>排左側隊伍</Tag>
          <Tag tone="frequency">2 台行駛中</Tag>
          <Tag tone="eta">5 分後發車</Tag>
        </TagRow>
        <div className="flex gap-2">
          <TimeChip state="past">05</TimeChip>
          <TimeChip state="next">20</TimeChip>
          <TimeChip state="later">35</TimeChip>
        </div>
      </Group>
    </div>
  );
}

export function Gallery() {
  return (
    <div className="grid min-h-dvh sm:grid-cols-2">
      <Panel />
      <div className="dark grid"><Panel /></div>
    </div>
  );
}
