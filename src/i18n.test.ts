import { expect, it } from "vitest";
import { BUS_DATA, TIMETABLES } from "./data";
import { STOP_EN, hasDataText, pickLang } from "./i18n";

it("每一站都有英文站名", () => {
  for (const r of Object.values(BUS_DATA).flat()) for (const s of [...r.stops, ...r.down]) expect(STOP_EN[s], s).toBeTruthy();
});

it("班表會顯示的文字都有英文", () => {
  const shown = Object.values(TIMETABLES).flatMap((t) => [...Object.values(t.days), ...Object.values(t.note)]);
  for (const i of Object.values(TIMETABLES).flatMap((t) => [...t.info.weekday, ...t.info.weekend])) shown.push(i.days, i.note ?? "", ...i.path.map(([n]) => n), ...(i.freq ?? []).flat(), ...(i.freqNote ?? []));
  for (const s of shown) if (s) expect(hasDataText(s), s).toBe(true);
});

it("語言：網址優先，其次上次的選擇，再看瀏覽器", () => {
  expect(pickLang("en", "zh", "zh-TW")).toBe("en");
  expect(pickLang("xx", "zh", "en-US")).toBe("zh");
  expect(pickLang(null, null, "zh-TW")).toBe("zh");
  expect(pickLang(null, null, "ja-JP")).toBe("en");
});
