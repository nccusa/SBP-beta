// 建置用的外掛：設了環境變數 SITE_PASSWORD，就把整頁加密，首頁換成輸入密碼的頁面（lock.html）。
// 密碼只從環境變數來，不寫進程式庫；沒設就照常輸出沒上鎖的網站（本機預覽、PR 檢查用）。
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Plugin } from "vite";
import { withCsp } from "./vite-plugins.ts";

/** 固定不變：每次重新部署算出的金鑰才會一樣，輸入過密碼的人不用再輸入。鹽不是秘密，換密碼也不必換 */
const SALT = createHash("sha256").update("shuttdule page-lock v1").digest().subarray(0, 16);
/** 和 lock.html 的 iterations 要一致 */
const ITERATIONS = 600_000;
const MIN_LENGTH = 8;

/** 16 bytes 鹽、12 bytes IV，其餘是 gzip 後以 AES-256-GCM 加密的整份網頁（結尾 16 bytes 是驗證碼） */
export function encryptPage(html: string, password: string): Buffer {
  const pw = password.normalize("NFKC").trim();
  if (pw.length < MIN_LENGTH) throw new Error(`SITE_PASSWORD 至少要 ${MIN_LENGTH} 個字`);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", pbkdf2Sync(pw, SALT, ITERATIONS, 32, "sha256"), iv);
  return Buffer.concat([SALT, iv, c.update(gzipSync(html)), c.final(), c.getAuthTag()]);
}

/** 放在 csp() 後面，加密的才是最後的成品 */
export function lock(password = process.env.SITE_PASSWORD): Plugin {
  let out = "";
  let root = "";
  return {
    name: "lock",
    apply: "build",
    configResolved(c) {
      root = c.root;
      out = join(c.root, c.build.outDir);
    },
    closeBundle() {
      if (!password) return;
      const index = join(out, "index.html");
      const html = readFileSync(index, "utf8");
      writeFileSync(join(out, "page.bin"), encryptPage(html, password));
      // 解開後的網頁寫進同一份文件，仍受這一頁的 CSP 限制，所以要連它的程式與樣式一起放行
      writeFileSync(index, withCsp(readFileSync(join(root, "lock.html"), "utf8"), html));
      // 分享縮圖會看出網站是什麼，解開後也用不到
      rmSync(join(out, "og-image.png"), { force: true });
      // manifest 不加密，名稱和描述也會看出來。iPhone 主畫面的名稱來自加密網頁裡的 apple-mobile-web-app-title，不受影響
      const manifest = join(out, "manifest.webmanifest");
      const { description: _, ...rest } = JSON.parse(readFileSync(manifest, "utf8"));
      writeFileSync(manifest, JSON.stringify({ ...rest, name: "Open NCCU", short_name: "Open NCCU" }));
    },
  };
}
