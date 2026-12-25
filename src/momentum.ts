// 換頁時擋住滑動的慣性。
//
// 手指離開後，頁面還會再滑一小段。這時點進另一頁，剩下的慣性會繼續捲新的那一頁，
// 看起來就像一打開就跳到班表。慣性由瀏覽器控制，程式沒辦法叫它停，只能等它結束：
//   整頁推進（stage.ts）：捲動中的還是舊的那一頁，新的一頁跟著捲動位置擺（看起來不動），慣性結束（whenQuiet）才換手
//   直接換頁（寬螢幕、減少動態效果）：鎖住捲動到慣性結束（holdScroll）
// 另外，iPhone 的 Safari 就算已經停住，換頁當下設的捲動位置也可能不算數（2026-12-25 的實機錄影），所以換手後再盯一下（pinScroll）
/** 最後一次捲動後這麼久（ms）沒有動靜，就當作慣性結束 */
const QUIET = 120;
/** 換頁前這麼久（ms）以內捲過，就可能還有慣性。比 QUIET 長，因為按下到換頁之間畫面可能正忙 */
const RECENT = 250;

let last = -Infinity;
let lastWheel = -Infinity;
const mark = (e: Event) => {
  last = performance.now();
  if (e.type === "wheel") lastWheel = last;
};

/** 開始留意捲動；回傳停止的函式 */
export function watchScroll() {
  addEventListener("wheel", mark, { passive: true });
  addEventListener("scroll", mark, { passive: true });
  return () => {
    removeEventListener("wheel", mark);
    removeEventListener("scroll", mark);
    release?.();
  };
}

/** 量滾輪的速度至少要看這麼久（ms） */
const SPAN = 80;
/**
 * 從滾輪事件分辨「還是慣性」和「使用者又滑了一次」：慣性只會越來越慢。
 * 看的是速度，不是單一事件的距離：畫面忙的時候，瀏覽器會把好幾個事件併成一個，距離會突然變大，速度不會。
 */
export function userWheel() {
  let sum = 0;
  let from = NaN;
  let dir = 0;
  let slowest = Infinity;
  let slowed = 0;
  /** 回傳 true：這是使用者新的一次捲動 */
  return (delta: number, at: number): boolean => {
    if (!delta) return false;
    if (dir && Math.sign(delta) !== dir) return true;
    dir = Math.sign(delta);
    if (Number.isNaN(from)) {
      from = slowed = at;
      return false;
    }
    sum += Math.abs(delta);
    if (at - from < SPAN) return false;
    const v = sum / (at - from); // px/ms
    sum = 0;
    from = at;
    if (v > slowest * 1.6 + 0.25) return true;
    if (v < slowest * 0.9) {
      slowest = v;
      slowed = at;
    }
    // 一直沒有變慢：是使用者在轉滑鼠滾輪，不是慣性。慣性最後的幾格也不太變，但很慢
    return v > 0.3 && at - slowed > 500;
  };
}

const presses = ["pointerdown", "touchstart", "keydown"] as const;
/** 慣性結束、或使用者按下、觸碰、按鍵、再滑一次時呼叫 done（一次）。沒有慣性就立刻呼叫。回傳取消的函式 */
export function whenQuiet(done: () => void): () => void {
  if (performance.now() - last > RECENT) {
    done();
    return () => {};
  }
  let raf = 0;
  const isUser = userWheel();
  const stop = () => {
    cancelAnimationFrame(raf);
    removeEventListener("wheel", wheel);
    presses.forEach((e) => removeEventListener(e, finish, true));
  };
  const finish = () => {
    stop();
    done();
  };
  const wheel = (e: WheelEvent) => {
    if (isUser(e.deltaY * (e.deltaMode ? 16 : 1), e.timeStamp)) finish();
  };
  // 連續兩格都沒有動靜才算：畫面忙的時候，這一格會比排隊中的滾輪事件先到
  let still = 0;
  const check = () => {
    still = performance.now() - last > QUIET ? still + 1 : 0;
    if (still > 2) return finish();
    raf = requestAnimationFrame(check);
  };
  addEventListener("wheel", wheel, { passive: true });
  // capture：先換手，這一次按下、觸碰才會作用在換好的畫面上
  presses.forEach((e) => addEventListener(e, finish, { passive: true, capture: true }));
  raf = requestAnimationFrame(check);
  return stop;
}

/** 換頁後盯著捲動位置多久（ms）：iPhone 的 Safari 換網址時會把縮小的網址列展開，這段時間它會把位置改回原本的 */
const WATCH = 600;
const inputs = [...presses, "wheel"] as const;
let unpin: (() => void) | null = null;
/** 捲到 y，並在接下來的 ms 內被移走就拉回來；使用者一動手就停 */
export function pinScroll(y: number, ms = WATCH) {
  unpin?.();
  const until = performance.now() + ms;
  let raf = 0;
  const stop = () => {
    unpin = null;
    cancelAnimationFrame(raf);
    inputs.forEach((e) => removeEventListener(e, stop, true));
  };
  const hold = () => {
    // 頁面比 y 短時捲到底就是對的，不必一直拉
    const to = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
    if (Math.abs(scrollY - to) > 1) scrollTo(0, to);
    if (performance.now() > until) return stop();
    raf = requestAnimationFrame(hold);
  };
  unpin = stop;
  // capture：先停下來，使用者自己的捲動不會被拉回去
  inputs.forEach((e) => addEventListener(e, stop, { passive: true, capture: true }));
  scrollTo(0, y);
  hold();
}

/** 鎖住捲動；回傳放開的函式 */
function lock() {
  const s = document.documentElement.style;
  s.overflowY = "hidden";
  // 捲軸佔位置的系統：鎖住時留著捲軸的寬度，版面不會左右跳
  s.scrollbarGutter = innerWidth > document.documentElement.clientWidth ? "stable" : "";
  return () => void (s.overflowY = s.scrollbarGutter = "");
}
/** 觸控板、滾輪還有慣性時鎖住捲動，沒有就不動。手指點下去時慣性已經停了，手機不用鎖 */
export const lockWheel = () => (performance.now() - lastWheel > RECENT ? () => {} : lock());

let release: (() => void) | null = null;
/** 直接換頁之後呼叫：捲到 y；還有慣性就鎖住捲動到它結束 */
export function holdScroll(y: number) {
  release?.(); // 鎖住期間又換一頁：改用新的位置重新鎖
  let cancel = () => {};
  let unlock = () => {};
  let over = false;
  const free = () => {
    over = true;
    release = null;
    cancel();
    unlock();
    removeEventListener("scroll", hold);
  };
  const hold = () => {
    if (Math.abs(scrollY - y) > 1) scrollTo(0, y);
  };
  pinScroll(y);
  cancel = whenQuiet(free);
  if (over) return;
  release = free;
  unlock = lock();
  addEventListener("scroll", hold, { passive: true });
}
