// Semantic slide → positioned boxes (before text fitting). 1280×720 canvas.
// Design rules (learned from polished template decks):
//  - one strong idea per slide, oversized numerals/titles, clear size hierarchy
//  - colour blocking instead of pale grey cards; accent panels carry the takeaway
//  - rhythm: dark full-bleed slides (cover, stats, closing) alternate with light content slides
//  - every slide has a graphic anchor (faint page numeral, rings, sun, rule) — not only text
import type { BulletsSlide, ChartSlide, CompareSide, CompareSlide, CoverSlide, MaterialTable, Slide, StatsSlide, TableSlide } from "../deck/types";
import { GAP_MARK } from "../deck/types";
import { tryResolve, DataRefError, resolveDataRef } from "../deck/dataref";
import { CANVAS_H, CANVAS_W, type Box, type Para, type Rect, type Run, type TextBox, type TextStyle } from "./boxes";
import type { Theme } from "./theme";

export interface LayoutCtx {
  theme: Theme;
  tables: MaterialTable[];
  pageNo: number;
  total: number;
  deckTitle: string;
  org?: string;
  date?: string;
  scene?: string;
}

const PAD = 80;
/** Title width stops short of the faint page numeral (x ≥ 930) so the two never overlap. */
const TITLE_W = 840;
const pad2 = (n: number) => String(n).padStart(2, "0");
const biz = (t: Theme) => t.id === "biz";

function text(role: string, r: Rect, paras: Para[] | string, style: TextStyle, fit?: [number, number]): Box {
  return { kind: "text", role, ...r, paras: typeof paras === "string" ? [gapPara(paras)] : paras, style, fit };
}

// ── material-gap placeholders ([待补充]) ─────────────────────────────────────
/** Text shown in place of GAP_MARK: inline "待补"; a field that is only the mark reads "待补数据". */
export const GAP_INLINE = "待补";
export const GAP_WHOLE = "待补数据";

/** Split text on GAP_MARK into runs; placeholder runs carry gap:true (chip in preview, highlight in PPTX). */
export function gapRuns(textIn: string, base: Omit<Run, "text"> = {}): Run[] {
  if (!textIn.includes(GAP_MARK)) return [{ text: textIn, ...base }];
  if (textIn.trim() === GAP_MARK) return [{ text: GAP_WHOLE, ...base, gap: true }];
  const out: Run[] = [];
  textIn.split(GAP_MARK).forEach((part, i) => {
    if (i > 0) out.push({ text: GAP_INLINE, ...base, gap: true });
    if (part) out.push({ text: part, ...base });
  });
  return out;
}
export const gapPara = (textIn: string, extra?: Partial<Para>): Para => ({ runs: gapRuns(textIn), ...extra });

/** Background, kicker, title, faint page numeral and footer. Returns the body rect. */
function chrome(s: Slide, c: LayoutCtx, out: Box[], dark = false): Rect {
  const t = c.theme;
  const ink = dark ? t.onDark : t.ink;
  const mute = dark ? t.onDarkMute : t.mute;
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: dark ? t.dark : t.bg, texture: t.texture && !dark });

  // faint oversized page numeral — graphic anchor
  out.push(text("bignum", { x: 930, y: 24, w: 270, h: 150 }, pad2(c.pageNo), { font: t.numFont, size: 132, weight: 800, color: dark ? (biz(t) ? "#1A3560" : "#2D2720") : t.numFaint, align: "right", valign: "middle", nowrap: true, lineHeight: 1 }));

  if (biz(t)) {
    out.push({ kind: "rect", role: "top-bar", x: 0, y: 0, w: CANVAS_W, h: 10, fill: t.accent });
    out.push({ kind: "rect", role: "top-bar", x: 0, y: 0, w: 220, h: 10, fill: dark ? t.accent2 : t.ink });
    out.push(text("kicker", { x: PAD, y: 44, w: 700, h: 24 }, `${c.scene ? c.scene + "　·　" : ""}${c.deckTitle}`, { font: "sans", size: 16, weight: 700, color: dark ? t.accent2 : t.accent, letterSpacing: 2, nowrap: true }, [12, 16]));
    out.push(text("title", { x: PAD, y: 78, w: TITLE_W, h: 104 }, s.title, { font: "sans", size: 44, weight: 800, color: ink, lineHeight: 1.22 }, [28, 44]));
  } else {
    out.push({ kind: "rect", role: "top-bar", x: PAD, y: 46, w: 44, h: 5, fill: t.accent });
    out.push(text("kicker", { x: PAD + 60, y: 38, w: 700, h: 24 }, `${c.scene ? c.scene + "　·　" : ""}${c.deckTitle}`, { font: "serif", size: 16, weight: 600, color: dark ? t.accent2 : t.accent, letterSpacing: 4, nowrap: true }, [12, 16]));
    out.push(text("title", { x: PAD, y: 78, w: TITLE_W, h: 104 }, s.title, { font: "serif", size: 48, weight: 800, color: ink, lineHeight: 1.2 }, [30, 48]));
  }
  // footer
  out.push({ kind: "rect", role: "rule", x: PAD, y: 672, w: 1120, h: 1, fill: dark ? (biz(t) ? "#27487D" : "#40382F") : t.line });
  out.push(text("footer", { x: PAD, y: 684, w: 800, h: 22 }, c.deckTitle, { font: biz(t) ? "sans" : "serif", size: 14, color: mute, nowrap: true }));
  const pn: Para = { runs: [{ text: pad2(c.pageNo), color: dark ? t.accent2 : t.accent, weight: 700 }, { text: ` / ${pad2(c.total)}` }] };
  out.push(text("pageno", { x: 900, y: 684, w: 300, h: 22 }, [pn], { font: biz(t) ? "sans" : "serif", size: 14, color: mute, align: "right", nowrap: true }));
  return { x: PAD, y: 204, w: 1120, h: 440 };
}

// ── cover / closing ─────────────────────────────────────────────────────────
// Rule: text never sits on rings/discs (except the ink seal, which is the disc's own glyph).
function cover(s: CoverSlide, c: LayoutCtx): Box[] {
  if (s.variant === "closing") return closing(s, c);
  const t = c.theme;
  const out: Box[] = [];
  const metaLine = [c.org, c.date].filter(Boolean).join("　");
  if (biz(t)) {
    out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.dark });
    // right accent panel with rings
    out.push({ kind: "rect", role: "deco", x: 880, y: 0, w: 400, h: CANVAS_H, fill: "#1B4F9E" });
    out.push({ kind: "rect", role: "deco", x: 940, y: 150, w: 280, h: 280, ellipse: true, line: { color: "#5C8AD8", width: 2 } });
    out.push({ kind: "rect", role: "deco", x: 985, y: 195, w: 190, h: 190, ellipse: true, fill: t.accent });
    out.push({ kind: "rect", role: "deco", x: 1050, y: 260, w: 60, h: 60, ellipse: true, fill: t.dark });
    out.push({ kind: "rect", role: "deco", x: 940, y: 500, w: 240, h: 6, fill: "#5C8AD8" });
    out.push({ kind: "rect", role: "deco", x: 940, y: 524, w: 160, h: 6, fill: "#5C8AD8" });
    out.push({ kind: "rect", role: "deco", x: 940, y: 548, w: 80, h: 6, fill: t.accent2 });
    out.push({ kind: "rect", role: "deco", x: 96, y: 130, w: 72, h: 8, fill: t.accent });
    if (s.kicker) out.push(text("kicker", { x: 96, y: 156, w: 740, h: 30 }, s.kicker, { font: "sans", size: 20, weight: 700, color: t.onDarkMute, letterSpacing: 5, nowrap: true }, [14, 20]));
    out.push(text("title", { x: 96, y: 204, w: 740, h: 200 }, s.title, { font: "sans", size: 72, weight: 800, color: t.onDark, lineHeight: 1.14, valign: "middle" }, [40, 72]));
    if (s.subtitle) out.push(text("subtitle", { x: 96, y: 426, w: 700, h: 110 }, s.subtitle, { font: "sans", size: 28, color: "#C9D8F4", lineHeight: 1.5 }, [18, 28]));
    if (metaLine) out.push(text("meta", { x: 96, y: 626, w: 700, h: 28 }, metaLine, { font: "sans", size: 18, weight: 600, color: t.onDarkMute, nowrap: true }, [12, 18]));
    return out;
  }
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.bg, texture: true });
  out.push({ kind: "rect", role: "deco", x: 780, y: 120, w: 360, h: 360, ellipse: true, fill: t.accent });
  out.push({ kind: "rect", role: "deco", x: 1060, y: 96, w: 56, h: 56, ellipse: true, fill: t.ink });
  const sealChars = (c.org || "汇报").replace(/\s/g, "").slice(0, 2);
  out.push(text("seal-text", { x: 780, y: 230, w: 360, h: 140 }, sealChars, { font: "serif", size: 112, weight: 700, color: t.onAccent, align: "center", valign: "middle", letterSpacing: 6, nowrap: true }, [56, 112]));
  out.push({ kind: "rect", role: "deco", x: 110, y: 110, w: 56, h: 5, fill: t.accent });
  if (s.kicker) out.push(text("kicker", { x: 110, y: 130, w: 600, h: 30 }, s.kicker, { font: "serif", size: 20, weight: 600, color: t.accent, letterSpacing: 8, nowrap: true }, [14, 20]));
  out.push(text("title", { x: 106, y: 176, w: 650, h: 250 }, s.title, { font: "serif", size: 68, weight: 700, color: t.ink, lineHeight: 1.16, valign: "middle" }, [40, 68]));
  if (s.subtitle) out.push(text("subtitle", { x: 110, y: 470, w: 600, h: 120 }, s.subtitle, { font: "serif", size: 26, color: t.body, lineHeight: 1.6 }, [18, 26]));
  if (metaLine) out.push(text("meta", { x: 110, y: 630, w: 640, h: 28 }, metaLine, { font: "serif", size: 18, color: t.mute, nowrap: true }, [12, 18]));
  out.push({ kind: "rect", role: "rule", x: 1176, y: 110, w: 1, h: 420, fill: t.line });
  out.push(text("vertical", { x: 1190, y: 110, w: 36, h: 420 }, `${c.scene || "汇报"} · 结论先行`, { font: "serif", size: 22, weight: 600, color: t.mute, letterSpacing: 10, vertical: true }));
  return out;
}

const THANKS = /^\s*(谢谢|感谢|致谢|thanks?|thank you|q\s*&\s*a)/i;

/**
 * Closing slide. With recap points / asks: "总结与请求" — numbered recap on the left (~60%),
 * an accent panel with 需要的支持 on the right, a small 谢谢 · 欢迎提问 in the corner.
 * Without them: a clean thank-you page whose decoration sits clear of all text.
 */
function closing(s: CoverSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const font = t.titleFont;
  const points = (s.points ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 3);
  const asks = (s.asks ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 3);
  const ruleInk = biz(t) ? "#27487D" : "#40382F";
  const metaLine = [c.org, c.date].filter(Boolean).join("　");
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.dark });
  if (biz(t)) out.push({ kind: "rect", role: "deco", x: 0, y: 0, w: CANVAS_W, h: 14, fill: t.accent });

  if (!points.length && !asks.length) {
    // clean thank-you: title block left, rings/disc bleed off the bottom-right corner
    if (biz(t)) {
      out.push({ kind: "rect", role: "deco", x: 840, y: 300, w: 560, h: 560, ellipse: true, line: { color: "#27487D", width: 2 } });
      out.push({ kind: "rect", role: "deco", x: 940, y: 400, w: 360, h: 360, ellipse: true, fill: "#1B4F9E" });
      out.push({ kind: "rect", role: "deco", x: 96, y: 200, w: 72, h: 8, fill: t.accent });
    } else {
      out.push({ kind: "rect", role: "deco", x: 880, y: 150, w: 280, h: 280, ellipse: true, fill: t.accent });
      out.push({ kind: "rect", role: "deco", x: 110, y: 200, w: 56, h: 5, fill: t.accent });
    }
    const x = biz(t) ? 96 : 110;
    out.push(text("title", { x, y: 226, w: 700, h: 150 }, s.title || "谢谢", { font, size: 104, weight: biz(t) ? 800 : 700, color: t.onDark, valign: "bottom", lineHeight: 1.12, letterSpacing: 8 }, [48, 104]));
    if (s.subtitle) out.push(text("subtitle", { x, y: 396, w: 700, h: 80 }, s.subtitle, { font, size: 28, color: t.onDarkMute, lineHeight: 1.4 }, [18, 28]));
    if (metaLine) out.push(text("meta", { x, y: 626, w: 700, h: 28 }, metaLine, { font, size: 18, weight: 600, color: t.onDarkMute, nowrap: true }, [12, 18]));
    return out;
  }

  const hasAsks = asks.length > 0;
  const panelX = hasAsks ? 800 : 860;
  const L = 96;
  const leftW = panelX - L - 64;
  out.push({ kind: "rect", role: "panel", x: panelX, y: 0, w: CANVAS_W - panelX, h: CANVAS_H, fill: t.accent });

  // left: deck label, heading, optional subtitle, numbered recap
  out.push({ kind: "rect", role: "deco", x: L, y: 74, w: 56, h: 5, fill: t.accent2 });
  out.push(text("kicker", { x: L, y: 92, w: leftW, h: 26 }, c.deckTitle, { font, size: 18, weight: 700, color: t.accent2, letterSpacing: 3, nowrap: true }, [12, 18]));
  const heading = !s.title || THANKS.test(s.title) ? (hasAsks ? "总结与请求" : "要点回顾") : s.title;
  const tallTitle = !points.length;
  out.push(text("title", { x: L, y: 128, w: leftW, h: tallTitle ? 200 : 96 }, heading, { font, size: 52, weight: biz(t) ? 800 : 700, color: t.onDark, lineHeight: 1.2, valign: tallTitle ? "middle" : "top" }, [30, 52]));
  let py = tallTitle ? 340 : 240;
  if (s.subtitle && !THANKS.test(s.subtitle)) {
    out.push(text("subtitle", { x: L, y: py, w: leftW, h: tallTitle ? 90 : 34 }, s.subtitle, { font, size: tallTitle ? 26 : 22, color: t.onDarkMute, lineHeight: 1.45 }, [14, tallTitle ? 26 : 22]));
    py += 52;
  }
  if (points.length) {
    py += 16;
    const rowH = Math.min(116, Math.floor((612 - py) / points.length));
    points.forEach((p, i) => {
      const ry = py + i * rowH;
      out.push({ kind: "rect", role: "rule", x: L, y: ry, w: leftW, h: 1, fill: ruleInk });
      out.push(text("recap-no", { x: L, y: ry + 18, w: 64, h: 40 }, pad2(i + 1), { font: t.numFont, size: 34, weight: 800, color: t.accent2, nowrap: true, lineHeight: 1 }));
      out.push(text("recap", { x: L + 80, y: ry + 16, w: leftW - 80, h: rowH - 26 }, p, { font: "sans", size: 26, weight: 600, color: t.onDark, lineHeight: 1.4 }, [16, 26]));
    });
  }

  // right panel
  const PX = panelX + 48;
  const PW = CANVAS_W - panelX - 96;
  if (hasAsks) {
    out.push(text("ask-label", { x: PX, y: 92, w: PW, h: 30 }, "需要的支持", { font, size: 22, weight: 700, color: t.onAccentMute, letterSpacing: 3, nowrap: true }, [14, 22]));
    out.push({ kind: "rect", role: "rule", x: PX, y: 136, w: 44, h: 4, fill: t.onAccent });
    const top = 172;
    const rowH = Math.min(150, Math.floor((600 - top) / asks.length));
    asks.forEach((a, i) => {
      const ry = top + i * rowH;
      out.push({ kind: "rect", role: "marker", x: PX, y: ry + 13, w: 10, h: 10, fill: t.onAccent });
      out.push(text("ask", { x: PX + 26, y: ry, w: PW - 26, h: rowH - 24 }, a, { font: "sans", size: 26, weight: 600, color: t.onAccent, lineHeight: 1.45 }, [16, 26]));
    });
    out.push(text("thanks", { x: L, y: 648, w: leftW, h: 26 }, ["谢谢 · 欢迎提问", metaLine].filter(Boolean).join("　｜　"), { font, size: 17, color: t.onDarkMute, nowrap: true }, [12, 17]));
  } else {
    out.push(text("thanks", { x: PX, y: 240, w: PW, h: 130 }, s.title && THANKS.test(s.title) ? s.title : "谢谢", { font, size: 88, weight: biz(t) ? 800 : 700, color: t.onAccent, align: "center", valign: "middle", letterSpacing: 8, nowrap: true }, [40, 88]));
    out.push(text("thanks-sub", { x: PX, y: 384, w: PW, h: 36 }, "欢迎提问", { font, size: 24, color: t.onAccentMute, align: "center", letterSpacing: 4, nowrap: true }, [14, 24]));
    if (metaLine) out.push(text("meta", { x: L, y: 648, w: leftW, h: 26 }, metaLine, { font, size: 17, color: t.onDarkMute, nowrap: true }, [12, 17]));
  }
  return out;
}

// ── bullets: cards (default) · list beside a key claim · timeline ──────────
// Head and body are separate boxes; fit.ts flows each body up to sit right under its fitted head.
function bullets(s: BulletsSlide, c: LayoutCtx): Box[] {
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const pts = s.points.slice(0, 4);
  const emph = s.emphasis != null && s.emphasis >= 0 && s.emphasis < pts.length ? s.emphasis : undefined;
  const style = s.style ?? "cards";
  if (style === "list") bulletList(s, pts, emph, B, c, out);
  else if (style === "timeline") bulletTimeline(pts, emph, B, c, out);
  else bulletCards(pts, emph, B, c, out);
  return out;
}

type Pt = BulletsSlide["points"][number];

/** Head box + body box below it (body is flowed up after fitting). */
function headBody(out: Box[], p: Pt, r: Rect, o: { headFit: [number, number]; bodyFit: [number, number]; headColor: string; bodyColor: string; font: TextStyle["font"]; share?: number; gap?: number }) {
  const gap = o.gap ?? 12;
  const headH = p.body ? Math.round((r.h - gap) * (o.share ?? 0.55)) : r.h;
  out.push(text("point-head", { x: r.x, y: r.y, w: r.w, h: headH }, p.head, { font: o.font, size: o.headFit[1], weight: 700, color: o.headColor, lineHeight: 1.3 }, o.headFit));
  if (p.body) out.push(text("point-body", { x: r.x, y: r.y + headH + gap, w: r.w, h: r.h - headH - gap }, p.body, { font: "sans", size: o.bodyFit[1], color: o.bodyColor, lineHeight: 1.5 }, o.bodyFit));
}

function bulletCards(pts: Pt[], emph: number | undefined, B: Rect, c: LayoutCtx, out: Box[]) {
  const t = c.theme;
  const n = Math.max(1, pts.length);
  const two = n <= 2;
  const gap = two ? 40 : 28;
  const cw = (B.w - (n - 1) * gap) / n;
  const h = B.h - 12;
  const y = B.y + 6;
  const numSize = two ? 88 : 64;
  const ruleY = two ? 136 : 112;
  const headTop = ruleY + 22;
  pts.forEach((p, i) => {
    const x = B.x + i * (cw + gap);
    const on = i === emph;
    if (biz(t)) out.push({ kind: "rect", role: "card", x, y, w: cw, h, fill: on ? t.accent : t.band, radius: 14 });
    else out.push({ kind: "rect", role: "card", x, y, w: cw, h, fill: on ? t.accent : "#FBF7EE", radius: 4, line: on ? undefined : { color: t.line, width: 1 } });
    const inset = two ? 40 : 32;
    out.push(text("badge-no", { x: x + inset, y: y + 24, w: 200, h: numSize + 14 }, pad2(i + 1), { font: t.numFont, size: numSize, weight: 800, color: on ? t.onAccentMute : biz(t) ? t.accent : t.accent2, nowrap: true, lineHeight: 1 }));
    out.push({ kind: "rect", role: "rule", x: x + inset, y: y + ruleY, w: 44, h: 4, fill: on ? t.onAccent : t.accent });
    headBody(out, p, { x: x + inset, y: y + headTop, w: cw - inset * 2, h: h - headTop - 32 }, {
      font: t.titleFont,
      headFit: two ? [22, 40] : n >= 4 ? [18, 28] : [20, 32],
      bodyFit: two ? [16, 26] : [15, 22],
      headColor: on ? t.onAccent : t.ink,
      bodyColor: on ? t.onAccentMute : t.body,
    });
  });
}

/** Core of a point-of-view title: the part after "：", when it carries the claim. */
export function titleCore(title: string): string | null {
  const m = title.match(/^[^：:]{1,24}[：:]\s*(.+)$/);
  const core = m?.[1]?.trim();
  return core && [...core].length >= 4 ? core : null;
}

function bulletList(s: BulletsSlide, pts: Pt[], emph: number | undefined, B: Rect, c: LayoutCtx, out: Box[]) {
  const t = c.theme;
  const n = Math.max(1, pts.length);
  const y = B.y + 6;
  const h = B.h - 12;
  // left: key-claim panel
  const panelW = 400;
  out.push({ kind: "rect", role: "panel", x: B.x, y, w: panelW, h, fill: biz(t) ? t.band : t.soft, radius: biz(t) ? 14 : 4 });
  out.push({ kind: "rect", role: "rule", x: B.x + 40, y: y + 44, w: 44, h: 5, fill: t.accent });
  out.push(text("claim-label", { x: B.x + 40, y: y + 64, w: panelW - 80, h: 28 }, "核心观点", { font: t.titleFont, size: 18, weight: 700, color: t.accent, letterSpacing: 3, nowrap: true }, [12, 18]));
  const claim = titleCore(s.title) ?? pts[emph ?? 0]?.head ?? s.title;
  out.push(text("claim", { x: B.x + 40, y: y + 112, w: panelW - 80, h: h - 112 - 40 }, claim, { font: t.titleFont, size: 40, weight: 700, color: t.ink, lineHeight: 1.35 }, [22, 40]));
  // right: numbered vertical list
  const x0 = B.x + panelW + 48;
  const w = B.x + B.w - x0;
  const rowH = h / n;
  const padY = n >= 4 ? 12 : n === 3 ? 18 : 26;
  const numSize = n >= 4 ? 34 : 40;
  pts.forEach((p, i) => {
    const ry = y + i * rowH;
    if (i > 0) out.push({ kind: "rect", role: "rule", x: x0, y: ry, w, h: 1, fill: t.line });
    const on = emph === undefined || i === emph;
    out.push(text("badge-no", { x: x0, y: ry + padY, w: 80, h: numSize + 6 }, pad2(i + 1), { font: t.numFont, size: numSize, weight: 800, color: on ? t.accent : t.accent2, nowrap: true, lineHeight: 1 }));
    headBody(out, p, { x: x0 + 96, y: ry + padY, w: w - 96, h: rowH - padY * 2 }, {
      font: t.titleFont,
      headFit: n >= 4 ? [18, 26] : n === 3 ? [20, 28] : [22, 32],
      bodyFit: n >= 3 ? [14, 20] : [15, 22],
      headColor: i === emph ? t.accent : t.ink,
      bodyColor: t.body,
      share: 0.5,
      gap: 6,
    });
  });
}

function bulletTimeline(pts: Pt[], emph: number | undefined, B: Rect, c: LayoutCtx, out: Box[]) {
  const t = c.theme;
  const n = Math.max(1, pts.length);
  const gap = n <= 2 ? 40 : 28;
  const cw = (B.w - (n - 1) * gap) / n;
  const lineY = B.y + 40;
  const D = 48;
  out.push({ kind: "rect", role: "timeline", x: B.x, y: lineY - 2, w: B.w, h: 4, fill: biz(t) ? t.accent3 : t.line });
  const cardY = lineY + D / 2 + 22;
  const cardH = B.y + B.h - 6 - cardY;
  pts.forEach((p, i) => {
    const x = B.x + i * (cw + gap);
    const on = i === emph;
    const inset = 28;
    out.push({ kind: "rect", role: "dot", x: x + inset, y: lineY - D / 2, w: D, h: D, ellipse: true, fill: emph === undefined || on ? t.accent : t.accent2, line: { color: t.bg, width: 4 } });
    out.push(text("dot-no", { x: x + inset, y: lineY - D / 2, w: D, h: D }, String(i + 1), { font: t.numFont, size: 22, weight: 700, color: t.onAccent, align: "center", valign: "middle", nowrap: true, lineHeight: 1 }));
    if (biz(t)) out.push({ kind: "rect", role: "card", x, y: cardY, w: cw, h: cardH, fill: on ? t.accent : t.band, radius: 14 });
    else out.push({ kind: "rect", role: "card", x, y: cardY, w: cw, h: cardH, fill: on ? t.accent : "#FBF7EE", radius: 4, line: on ? undefined : { color: t.line, width: 1 } });
    headBody(out, p, { x: x + inset, y: cardY + 28, w: cw - inset * 2, h: cardH - 28 - 28 }, {
      font: t.titleFont,
      headFit: n <= 2 ? [22, 34] : n >= 4 ? [18, 26] : [20, 30],
      bodyFit: n <= 2 ? [16, 24] : [14, 21],
      headColor: on ? t.onAccent : t.ink,
      bodyColor: on ? t.onAccentMute : t.body,
    });
  });
}

// ── stats: dark full-bleed slide, giant numerals ────────────────────────────
function stats(s: StatsSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out, true);
  const items = s.stats.slice(0, 3);
  const n = Math.max(1, items.length);
  const gap = 40;
  const w = (B.w - (n - 1) * gap) / n;
  const y = B.y + 10;
  items.forEach((it, i) => {
    const x = B.x + i * (w + gap);
    if (i > 0) out.push({ kind: "rect", role: "rule", x: x - gap / 2, y: y + 10, w: 1, h: 340, fill: biz(t) ? "#27487D" : "#40382F" });
    out.push({ kind: "rect", role: "card-rule", x, y, w: 64, h: 6, fill: i === 0 ? t.accent2 : t.onDarkMute });
    if (it.value.trim() === GAP_MARK) {
      // material gap: a dashed fill-in slot instead of a giant grey "[待补充]"
      out.push({ kind: "rect", role: "stat-gap", x, y: y + 52, w: Math.min(w - 10, 300), h: 120, fill: t.gapFill, radius: 12, line: { color: t.gapInk, width: 2, dash: true } });
      out.push(text("stat-gap-text", { x, y: y + 52, w: Math.min(w - 10, 300), h: 120 }, GAP_WHOLE, { font: "sans", size: 36, weight: 700, color: t.gapInk, align: "center", valign: "middle", lineHeight: 1.2, nowrap: true }, [20, 36]));
    } else {
      const color = i === 0 ? (biz(t) ? "#FFFFFF" : t.accent2) : t.onDark;
      const runs: Run[] = [...gapRuns(it.value), ...(it.unit ? [{ text: it.unit, scale: 0.42, weight: 700 as const, color: t.accent2 }] : [])];
      out.push(text("stat-value", { x, y: y + 30, w: w - 10, h: 150 }, [{ runs }], { font: t.numFont, size: 132, weight: 800, color, lineHeight: 1.0, valign: "bottom", letterSpacing: -2, nowrap: true }, [48, 132]));
    }
    out.push(text("stat-label", { x, y: y + 206, w: w - 10, h: 44 }, it.label, { font: biz(t) ? "sans" : "serif", size: 30, weight: 700, color: t.onDark, lineHeight: 1.3 }, [18, 30]));
    if (it.caption) out.push(text("stat-caption", { x, y: y + 262, w: w - 10, h: 110 }, it.caption, { font: "sans", size: 21, color: t.onDarkMute, lineHeight: 1.5 }, [14, 21]));
  });
  return out;
}

// ── compare: coloured header bands ──────────────────────────────────────────
function compare(s: CompareSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const colW = (B.w - 56) / 2;
  const y = B.y + 6;
  const h = B.h - 12;
  const headH = 88;
  const side = (sd: CompareSide, x: number, left: boolean) => {
    const bandFill = left ? t.accent : t.dark;
    out.push({ kind: "rect", role: "card", x, y, w: colW, h, fill: biz(t) ? t.band : "#FBF7EE", radius: biz(t) ? 14 : 4, line: biz(t) ? undefined : { color: t.line, width: 1 } });
    out.push({ kind: "rect", role: "card-head", x, y, w: colW, h: headH, fill: bandFill, radius: biz(t) ? 14 : 4 });
    out.push({ kind: "rect", role: "card-head", x, y: y + headH - 16, w: colW, h: 16, fill: bandFill });
    out.push(text("col-head", { x: x + 36, y: y + 14, w: colW - 72 - (sd.tag ? 150 : 0), h: 60 }, sd.head, { font: t.titleFont, size: 34, weight: 800, color: left ? t.onAccent : t.onDark, valign: "middle", lineHeight: 1.2 }, [22, 34]));
    if (sd.tag) out.push(text("col-tag", { x: x + colW - 36 - 150, y: y + 14, w: 150, h: 60 }, sd.tag, { font: t.numFont, size: 40, weight: 800, color: left ? t.onAccent : t.accent2, align: "right", valign: "middle", nowrap: true }, [20, 40]));
    out.push(text("col-items", { x: x + 36, y: y + headH + 28, w: colW - 72, h: h - headH - 52 }, sd.items.slice(0, 6).map((it) => gapPara(it, { bullet: true })), { font: "sans", size: 25, color: t.body, lineHeight: 1.45, paraGap: 16 }, [16, 25]));
  };
  side(s.left, B.x, true);
  side(s.right, B.x + colW + 56, false);
  out.push({ kind: "rect", role: "vs", x: B.x + colW - 4, y: y + headH / 2 - 28 + 2, w: 64, h: 56, ellipse: true, fill: t.bg, line: { color: t.line, width: 2 } });
  out.push(text("vs-text", { x: B.x + colW - 4, y: y + headH / 2 - 28 + 2, w: 64, h: 56 }, "VS", { font: t.numFont, size: 22, weight: 800, color: t.ink, align: "center", valign: "middle", nowrap: true }));
  return out;
}

// ── table: filled header row ────────────────────────────────────────────────
function table(s: TableSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const data = resolveOrMissing(s.data, c, B, out);
  if (!data) return out;
  const n = Math.min(data.cells.length, 10);
  const rowH = Math.max(46, Math.min(70, (B.h - 12) / (n + 1)));
  const fontSize = Math.round(Math.max(18, Math.min(28, rowH * 0.42)));
  out.push({
    kind: "table", role: "table", x: B.x, y: B.y + 6, w: B.w, h: rowH * (n + 1),
    data: { ...data, cells: data.cells.slice(0, n), categories: data.categories.slice(0, n) },
    highlight: s.highlight, fontSize, rowH,
    headFill: biz(t) ? t.dark : t.ink, headInk: biz(t) ? t.onDark : t.bg, hlFill: biz(t) ? "#DCE8FB" : "#F3DDD3",
  });
  return out;
}

// ── chart: chart card + solid accent takeaway panel ─────────────────────────
function chart(s: ChartSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const refValues = s.chart.line && s.chart.type === "bar" ? [...s.chart.data.values, s.chart.line] : s.chart.data.values;
  const data = resolveOrMissing({ ...s.chart.data, values: refValues }, c, B, out);
  if (!data) return out;
  const tk = s.takeaway;
  const cardW = tk ? 740 : B.w;
  const y = B.y + 6;
  const h = B.h - 12;
  out.push({ kind: "rect", role: "card", x: B.x, y, w: cardW, h, fill: biz(t) ? t.band : "#F1EADA", radius: biz(t) ? 14 : 4 });
  out.push({ kind: "chart", role: "chart", x: B.x + 24, y: y + 20, w: cardW - 48, h: h - 36, type: s.chart.type, data, line: s.chart.line ? data.series[data.series.length - 1]?.name : undefined, highlight: s.chart.highlight });
  if (tk) {
    const x = B.x + cardW + 28;
    const w = B.x + B.w - x;
    out.push({ kind: "rect", role: "card", x, y, w, h, fill: t.accent, radius: biz(t) ? 14 : 4 });
    out.push({ kind: "rect", role: "rule", x: x + 32, y: y + 40, w: 44, h: 4, fill: t.onAccent });
    out.push(text("take-label", { x: x + 32, y: y + 56, w: w - 64, h: 28 }, tk.label, { font: "sans", size: 19, weight: 700, color: t.onAccentMute, letterSpacing: 2, nowrap: true }, [13, 19]));
    out.push(text("take-value", { x: x + 32, y: y + 96, w: w - 64, h: 100 }, tk.value, { font: t.numFont, size: 76, weight: 800, color: t.onAccent, lineHeight: 1.05, nowrap: true }, [36, 76]));
    if (tk.text) out.push(text("take-text", { x: x + 32, y: y + 214, w: w - 64, h: 110 }, tk.text, { font: "sans", size: 21, color: t.onAccent, lineHeight: 1.5 }, [14, 21]));
    if (s.chart.line && s.chart.type === "bar") {
      out.push({ kind: "rect", role: "legend-line", x: x + 32, y: y + h - 44, w: 34, h: 0, line: { color: t.onAccent, width: 2, dash: true } });
      out.push(text("legend", { x: x + 76, y: y + h - 56, w: w - 108, h: 24 }, data.series[data.series.length - 1].name, { font: "sans", size: 17, color: t.onAccentMute, nowrap: true }, [12, 17]));
    }
  }
  return out;
}

function resolveOrMissing(ref: Parameters<typeof resolveDataRef>[0], c: LayoutCtx, B: Rect, out: Box[]) {
  const data = tryResolve(ref, c.tables);
  if (data && data.cells.length) return data;
  let message = "数据引用无法解析";
  try {
    resolveDataRef(ref, c.tables);
  } catch (e) {
    if (e instanceof DataRefError) message = e.message;
  }
  out.push({ kind: "missing", role: "missing", x: B.x, y: B.y + 20, w: B.w, h: B.h - 40, message });
  return null;
}

export type { TextBox };
export function layoutSlide(s: Slide, c: LayoutCtx): Box[] {
  switch (s.layout) {
    case "cover":
      return cover(s, c);
    case "bullets":
      return bullets(s, c);
    case "stats":
      return stats(s, c);
    case "compare":
      return compare(s, c);
    case "table":
      return table(s, c);
    case "chart":
      return chart(s, c);
  }
}
