import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { lock } from "./vite-lock.ts";
import { csp, selfHostFonts } from "./vite-plugins.ts";

// 程式與樣式都放進單一 index.html，字型另放 fonts/，整個 dist/ 可直接放到任何靜態主機。
// 只輸出正式頁；admin.html、preview.html、ui.html 等開發與測試頁用 npm run dev 開，不上正式網站。
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), viteSingleFile(), selfHostFonts(), csp(), lock()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: process.env.OUT ?? "dist", emptyOutDir: true },
});
