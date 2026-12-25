import { expect, it } from "vitest";
import { BUS_DATA, TIMETABLES } from "./data";
import { STOP_EN, hasDataText, pickLang, remember, type Lang } from "./i18n";

it("每一站都有英文站名", () => {
  for (const r of Object.values(BUS_DATA).flat()) for (const s of [...r.stops, ...r.down]) expect(STOP_EN[s], s).toBeTruthy();
});

it("班表會顯示的文字都有英文", () => {
  const shown = Object.values(TIMETABLES).flatMap((t) => [...Object.values(t.days), ...Object.values(t.note)]);
  for (const i of Object.values(TIMETABLES).flatMap((t) => [...t.info.weekday, ...t.info.weekend])) shown.push(i.days, i.note ?? "", ...i.path.map(([n]) => n), ...(i.freq ?? []).flat(), ...(i.freqNote ?? []));
  for (const s of shown) if (s) expect(hasDataText(s), s).toBe(true);
});

it("語言：選過的優先，再看瀏覽器", () => {
  expect(pickLang(["en", "zh"], "zh-TW")).toBe("en");
  expect(pickLang(["xx", "zh"], "en-US")).toBe("zh");
  expect(pickLang([null, null], "zh-TW")).toBe("zh");
  expect(pickLang([null, null], "ja-JP")).toBe("en");
});

it("語言：連續兩次打開都切到同一種才記住", () => {
  // 一次打開 = 依序按了哪些；回傳下次打開會用的語言
  const visits = (...all: Lang[][]) => {
    let s: { saved: Lang; tried: Lang | "" } = { saved: "zh", tried: "" };
    return all.map((taps) => {
      const start = s;
      for (const t of taps) s = remember(start.saved, start.tried, t);
      return s.saved;
    });
  };
  expect(visits(["en"])).toEqual(["zh"]);
  expect(visits(["en"], ["en"])).toEqual(["zh", "en"]);
  // 中間有一次沒切，不算切回中文
  expect(visits(["en"], [], ["en"])).toEqual(["zh", "zh", "en"]);
  // 同一次打開裡來回切，只算最後的結果
  expect(visits(["en", "zh", "en"])).toEqual(["zh"]);
  expect(visits(["en"], ["en", "zh"], ["en"])).toEqual(["zh", "zh", "zh"]);
  // 記住英文之後，切回中文也要連續兩次
  expect(visits(["en"], ["en"], ["zh"], ["zh"])).toEqual(["zh", "en", "en", "zh"]);
});
