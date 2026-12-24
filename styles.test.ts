// 讀檔案要用 node，和 vite-plugins.test.ts 一樣放在 src 外面
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SPRING, TIME } from "./src/components/bus/time";

it("styles.css 的動畫時間和 TIME 一樣", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toContain(`--fade: ${TIME.fade}ms;`);
  expect(css).toContain(`--move: ${TIME.move}ms;`);
  expect(css).toContain(`--spring: ${SPRING};`);
});

// 按鈕、連結、卡片只能從 components/ui 拿，改一處全站一起變。開發用的頁面（admin、demo、loop、preview、測試面板）不管
it("畫面和校車元件不自己畫按鈕、連結、卡片", () => {
  const own = /<(button|a|summary)[\s>]|\b(numo-card|numo-divider|text-link|shadow-crater|btn-[a-z-]+)\b|focus-visible:ring/;
  const bad = ["src/screens", "src/components/bus"].flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((f) =>
        readFileSync(`${dir}/${f}`, "utf8")
          .split("\n")
          .flatMap((line, i) => (own.test(line) ? [`${dir}/${f}:${i + 1} ${line.trim()}`] : [])),
      ),
  );
  expect(bad).toEqual([]);
});
