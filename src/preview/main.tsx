// 動畫測試頁（preview.html）：獨立入口，正式頁不含這裡的程式
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { followTheme } from "@/theme";
import { Preview } from "./Preview";

followTheme();
createRoot(document.getElementById("root")!).render(<Preview />);
