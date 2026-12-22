// 全站動畫試驗台（motion-lab.html）：獨立入口，正式頁（index.html）不含這裡的程式。
// 同一份檔案同時是外殼與手機畫面：外殼把自己的樣式與程式放進 iframe（srcdoc），iframe 才有真正 393px 寬的視窗，
// 斷點、捲動、View Transitions 都和手機上一樣；只有一個 HTML，下載後離線也能開。
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { followTheme } from "@/theme";
import { Frame } from "./Frame";
import { Shell } from "./Shell";

declare global {
  var __LAB_FRAME__: 1 | undefined;
}

const root = createRoot(document.getElementById("root")!);
if (globalThis.__LAB_FRAME__) {
  document.documentElement.dataset.theme = "light";
  followTheme();
  root.render(<Frame />);
} else {
  const parts = [...document.querySelectorAll('style,link[rel="stylesheet"],script[type="module"]')].map((x) => x.outerHTML).join("");
  const srcdoc = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{scrollbar-width:none;overflow-x:clip}</style><script>window.__LAB_FRAME__=1</script>${parts}</head><body><div id="root"></div></body></html>`;
  root.render(
    <StrictMode>
      <Shell srcdoc={srcdoc} />
    </StrictMode>,
  );
}
