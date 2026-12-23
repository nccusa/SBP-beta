// 讀檔案要用 node，和 vite-plugins.test.ts 一樣放在 src 外面
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SPRING, TIME } from "./src/components/bus/time";

it("styles.css 的動畫時間和 TIME 一樣", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toContain(`--fade: ${TIME.fade}ms;`);
  expect(css).toContain(`--move: ${TIME.move}ms;`);
  expect(css).toContain(`--spring: ${SPRING};`);
});
