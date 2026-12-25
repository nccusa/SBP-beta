// 動畫檢查：在模擬的 iPhone 上，把每個操作、以及「還沒走完又做了另一件事」的組合全部演一遍，逐格檢查（規則在 src/check/rules.ts）。
//
//   npm run motion                 全部
//   npm run motion -- '路線|lang'    只跑名稱符合的
//
// 一定要用手機模式（isMobile）：畫面被內容撐寬而縮小，電腦版的瀏覽器量不到。
// 模擬的是 Chromium，不是 iPhone 的 Safari。狀態列與網址列的裁切、慣性捲動仍然要用真的手機看。
import { existsSync } from "node:fs";
import { chromium, devices, type Page } from "playwright-core";
import { createServer } from "vite";
import type { Case } from "../src/check/cases.ts";
import type { Result } from "../src/check/main.ts";

const PAGES = 12; // 同時開幾支手機
const RANDOM = 60; // 亂按幾串
const LOCAL = "/opt/pw-browsers/chromium";

const only = new RegExp(process.argv[2] ?? "");
const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false, watch: null }, logLevel: "error" });
await server.listen();
const url = `${server.resolvedUrls!.local[0]}motion-check.html`;
const browser = await chromium.launch({ ...(existsSync(LOCAL) ? { executablePath: LOCAL } : { channel: "chrome" }), args: ["--disable-frame-rate-limit", "--disable-gpu-vsync"] });

async function phone(): Promise<Page> {
  const page = await browser.newPage({ ...devices["iPhone 15"], locale: "zh-TW" });
  page.on("pageerror", (e) => {
    console.error("程式錯誤", e.message);
    process.exitCode = 1;
  });
  await page.goto(url);
  await page.waitForFunction(() => !!window.check);
  return page;
}

const first = await phone();
const list: Case[] = (await first.evaluate((n) => window.check.all(n), RANDOM)).filter((c) => only.test(c.name));
console.log(`${list.length} 種組合`);
let bad = 0;
function report(r: Result) {
  bad++;
  console.log(`\n✗ ${r.name}`);
  for (const p of r.problems.slice(0, 8)) console.log(`    ${p.rule}　${p.at} ms　${p.what}`);
  if (r.problems.length > 8) console.log(`    ……還有 ${r.problems.length - 8} 個`);
}
/** 沒按到的：那一刻被別頁蓋住、還沒出現。只列出來，不算錯 */
const missed: string[] = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(PAGES, list.length) }, async (_, k) => {
    const page = k ? await phone() : first;
    while (next < list.length) {
      const r = await page.evaluate((c) => window.check.run(c), list[next++]);
      if (r.problems.length) report(r);
      if (!r.name.startsWith("亂按") && r.hit.includes(false)) missed.push(r.name);
    }
  }),
);
await browser.close();
await server.close();

if (missed.length) console.log(`\n有一步沒按到的 ${missed.length} 種：${missed.join("、")}`);
console.log(bad ? `\n${bad} 種有問題` : "都沒有問題");
process.exit(bad ? 1 : process.exitCode);
