// 建置用的兩個外掛：字型放在自己的網站、正式頁加上內容安全政策（CSP）。
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";

const require = createRequire(import.meta.url);

/** 字型套件與用到的字重；版本由 package-lock.json 固定 */
const FONTS: [pkg: string, weights: number[]][] = [
  ["@fontsource/outfit", [400, 500, 600, 700]],
  ["@fontsource/noto-sans-tc", [400, 500, 700]],
];

/** 合併各字重的 CSS，只留 woff2（支援 DecompressionStream 的瀏覽器都支援），並列出要一起放上去的檔案 */
function collectFonts() {
  const files = new Map<string, string>(); // 檔名 → 來源路徑
  let css = "";
  for (const [pkg, weights] of FONTS) {
    const dir = dirname(require.resolve(`${pkg}/package.json`));
    // OFL 授權要求散布字型時附上授權全文
    files.set(`LICENSE-${pkg.split("/")[1]}.txt`, join(dir, "LICENSE"));
    for (const w of weights) {
      css += readFileSync(join(dir, `${w}.css`), "utf8")
        .replace(/,\s*url\([^)]*\.woff\) format\('woff'\)/g, "")
        .replace(/url\(\.\/files\/([^)]+)\)/g, (_, name: string) => {
          files.set(name, join(dir, "files", name));
          return `url(./${name})`;
        })
        .replace(/\/\*.*?\*\/\s*/g, "");
    }
  }
  return { css, files };
}

/**
 * 字型放在自己的網站（fonts/），不從外部 CDN 載入。
 * 中文字型依字元範圍切成約一百個小檔，瀏覽器只下載畫面用到的，所以不內嵌進 HTML。
 */
export function selfHostFonts(): Plugin {
  const { css, files } = collectFonts();
  const v = createHash("sha256").update(css).digest("hex").slice(0, 8);
  let out = "";
  let building = false;
  return {
    name: "self-host-fonts",
    configResolved(c) {
      out = join(c.root, c.build.outDir, "fonts");
      building = c.command === "build";
    },
    // post：在 Vite 處理完 HTML 之後才放，不會被當成要打包的樣式
    transformIndexHtml: { order: "post", handler: () => [{ tag: "link", attrs: { rel: "stylesheet", href: `./fonts/fonts.css?v=${v}` }, injectTo: "head" }] },
    configureServer(server) {
      server.middlewares.use("/fonts", (req, res, next) => {
        const name = (req.url ?? "").slice(1).split("?")[0];
        const file = files.get(name);
        if (name !== "fonts.css" && !file) return next();
        res.setHeader("content-type", file ? "font/woff2" : "text/css");
        res.end(file ? readFileSync(file) : css);
      });
    },
    closeBundle() {
      if (!building) return;
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, "fonts.css"), css);
      for (const [name, from] of files) copyFileSync(from, join(out, name));
    },
  };
}

/** 頁面可以連到哪裡。加新的外部服務時，這裡要一起加，否則瀏覽器會擋下 */
const POLICY = {
  "default-src": "'none'",
  "script-src": "https://www.googletagmanager.com",
  "style-src": "'self'",
  "font-src": "'self'",
  "img-src": "'self' data: https://*.google-analytics.com https://www.googletagmanager.com",
  // 公車即時資料；其餘是 Google Analytics 的收數端點
  "connect-src": "https://tcgbusfs.blob.core.windows.net https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.google.com",
  "manifest-src": "'self'",
  "base-uri": "'none'",
  "form-action": "'none'",
};

const sha256 = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;

/** 給 HTML 加上 CSP：內嵌的程式與樣式用雜湊放行，其他一律不執行。
 *  unlocks：上鎖時（vite-lock.ts）解開後會寫進同一份文件的網頁，它的程式與樣式也要放行，並允許下載加密檔 */
export function withCsp(html: string, unlocks = ""): string {
  const inline = (tag: string) => [...(html + unlocks).matchAll(new RegExp(`<${tag}\\b(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => sha256(m[1]));
  const extra: Record<string, string[]> = { "script-src": inline("script"), "style-src": inline("style") };
  if (unlocks) extra["connect-src"] = ["'self'"];
  if (!extra["script-src"].length) throw new Error("CSP：找不到內嵌的程式，雜湊會對不上");
  const policy = Object.entries(POLICY).map(([k, v]) => [k, ...(extra[k] ?? []), v].join(" ")).join("; ");
  const charset = '<meta charset="UTF-8" />';
  if (!html.includes(charset)) throw new Error("CSP：找不到插入的位置");
  // 用函式取代，內容裡的 $ 才不會被當成特殊符號
  return html.replace(charset, () => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}

/** 建置完成後改寫 index.html（要等程式與樣式都內嵌進去，雜湊才會對） */
export function csp(): Plugin {
  let file = "";
  return {
    name: "csp",
    apply: "build",
    configResolved(c) {
      file = join(c.root, c.build.outDir, "index.html");
    },
    closeBundle() {
      writeFileSync(file, withCsp(readFileSync(file, "utf8")));
    },
  };
}
