// Presentation mode (0 CU): full-window slides at the largest 16:9 fit, keyboard navigation,
// optional presenter panel (notes, next slide, timer). Proof marks are always off here.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Deck } from "../deck/types";
import type { BuiltDeck } from "./build";
import { SlideView } from "../render/SlideView";
import { THEMES } from "../render/theme";
import { fit169, fmtClock, presentKey } from "./logic";

export interface PresentProps {
  deck: Deck;
  built: BuiltDeck;
  start: number;
  /** Called with the slide the presenter ended on. */
  onClose: (index: number) => void;
}

const PANEL_W = 300;
const PAD = 24;

export function Present({ deck, built, start, onClose }: PresentProps) {
  const n = deck.slides.length;
  const [i, setI] = useState(Math.max(0, Math.min(start, n - 1)));
  const [panel, setPanel] = useState(false);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [t0, setT0] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [idle, setIdle] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const iRef = useRef(i);
  iRef.current = i;
  const theme = THEMES[deck.theme];

  // Window size → slide size (also follows the host window / fullscreen changes).
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  // Try real fullscreen (may be refused inside the host iframe — the overlay already covers the app window).
  useEffect(() => {
    const el = root.current;
    el?.focus();
    let entered = false;
    const onFs = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) onClose(iRef.current); // the browser's own Esc left fullscreen: leave presentation too
    };
    document.addEventListener("fullscreenchange", onFs);
    el?.requestFullscreen?.().catch(() => undefined);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    };
  }, []);

  // Keyboard: captured at window level so nothing in the editor underneath reacts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = presentKey(e.key);
      if (!k) return;
      e.preventDefault();
      e.stopPropagation();
      if (k === "next") setI((x) => Math.min(n - 1, x + 1));
      else if (k === "prev") setI((x) => Math.max(0, x - 1));
      else if (k === "first") setI(0);
      else if (k === "last") setI(n - 1);
      else if (k === "panel") setPanel((p) => !p);
      else if (k === "exit") onClose(iRef.current);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [n, onClose]);

  // Timer (presenter panel) + auto-hide the controls while the mouse rests.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    let t = window.setTimeout(() => setIdle(true), 2200);
    const on = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 2200);
    };
    window.addEventListener("mousemove", on);
    return () => {
      window.removeEventListener("mousemove", on);
      window.clearTimeout(t);
    };
  }, []);

  const avail = panel ? { w: size.w - PANEL_W - PAD * 3, h: size.h - PAD * 2 - 28 } : { w: size.w, h: size.h - 28 };
  const fit = fit169(avail.w, avail.h);
  const next = i + 1 < n ? i + 1 : null;
  const notes = deck.slides[i].notes;
  const go = (d: number) => setI((x) => Math.max(0, Math.min(n - 1, x + d)));

  return (
    <div class={`present${panel ? " with-panel" : ""}${idle ? " idle" : ""}`} ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="演示">
      <div class="present-main">
        <div class="present-slide" onClick={() => go(1)} title="点击下一页">
          <SlideView key={i} boxes={built.slides[i].boxes} theme={theme} width={fit.width} />
        </div>
        <div class="present-bar">
          <button class="pbtn" onClick={() => go(-1)} disabled={i === 0} aria-label="上一页">
            ‹
          </button>
          <span class="present-page" aria-live="polite">
            {i + 1} / {n}
          </span>
          <button class="pbtn" onClick={() => go(1)} disabled={i === n - 1} aria-label="下一页">
            ›
          </button>
          <span class="present-hint">←/→ 翻页 · N 演讲者视图 · Esc 退出</span>
          <button class="pbtn wide" onClick={() => setPanel(!panel)} aria-pressed={panel}>
            演讲者视图
          </button>
          <button class="pbtn wide" onClick={() => onClose(iRef.current)}>
            退出
          </button>
        </div>
      </div>
      {panel && (
        <aside class="present-panel">
          <div class="pp-timer">
            <span class="pp-l">已用时</span>
            <b>{fmtClock(now - t0)}</b>
            <button class="pbtn wide" onClick={() => (setT0(Date.now()), setNow(Date.now()))}>
              重新计时
            </button>
          </div>
          <div class="pp-next">
            <span class="pp-l">下一页{next != null ? ` · 第 ${next + 1} 页` : ""}</span>
            {next != null ? <SlideView boxes={built.slides[next].boxes} theme={theme} width={PANEL_W - 32} /> : <div class="pp-end">已是最后一页</div>}
          </div>
          <div class="pp-notes">
            <span class="pp-l">讲稿备注 · 第 {i + 1} 页</span>
            <p>{notes || "（这一页没有讲稿备注）"}</p>
          </div>
        </aside>
      )}
    </div>
  );
}
