import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { withCsp } from "./vite-plugins";

const page = (body: string) => `<head>\n    <meta charset="UTF-8" />\n${body}</head>`;
const hash = (s: string) => createHash("sha256").update(s).digest("base64");

test("內嵌的程式與樣式用雜湊放行，不開 unsafe-inline", () => {
  const out = withCsp(page(`<script type="module">let a = "$&";</script><style>b{}</style>`));
  expect(out).toContain(`script-src 'sha256-${hash('let a = "$&";')}'`);
  expect(out).toContain(`style-src 'sha256-${hash("b{}")}'`);
  expect(out).not.toContain("unsafe-");
  // 政策要在所有程式之前
  expect(out.indexOf("Content-Security-Policy")).toBeLessThan(out.indexOf("<script"));
});

test("沒有內嵌程式時直接失敗，不會放上一個打不開的網站", () => {
  expect(() => withCsp(page(""))).toThrow();
});
