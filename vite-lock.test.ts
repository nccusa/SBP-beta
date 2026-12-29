import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { encryptPage } from "./vite-lock";

const PW = "correct horse 校車";
const open = (b: Buffer, pw: string) => {
  const d = createDecipheriv("aes-256-gcm", pbkdf2Sync(pw, b.subarray(0, 16), 600_000, 32, "sha256"), b.subarray(16, 28));
  d.setAuthTag(b.subarray(-16));
  return gunzipSync(Buffer.concat([d.update(b.subarray(28, -16)), d.final()])).toString();
};

test("密碼對才解得開", () => {
  const b = encryptPage("<p>校車</p>", ` ${PW} `);
  expect(open(b, PW)).toBe("<p>校車</p>");
  expect(() => open(b, "wrong password")).toThrow();
});

test("重新部署後鹽不變（輸入過的人不用再輸入），IV 每次都換", () => {
  const [a, b] = [encryptPage("x", PW), encryptPage("x", PW)];
  expect(a.subarray(0, 16)).toEqual(b.subarray(0, 16));
  expect(a.subarray(16, 28)).not.toEqual(b.subarray(16, 28));
});

test("太短的密碼直接失敗", () => {
  expect(() => encryptPage("x", "1234")).toThrow();
});

test("輸入密碼的頁面不透露網站是什麼（註解以外）", () => {
  expect(readFileSync("lock.html", "utf8").replace(/<!--.*?-->|\/\/.*$/gms, "")).not.toMatch(/校車|公車|政大|NCCU|shuttle|bus/i);
});
