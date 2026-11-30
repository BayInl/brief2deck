// Semantic slide → positioned boxes (before text fitting). 1280×720 canvas.
// Design rules (learned from polished template decks):
//  - one strong idea per slide, oversized numerals/titles, clear size hierarchy
//  - colour blocking instead of pale grey cards; accent panels carry the takeaway
//  - rhythm: dark full-bleed slides (cover, stats, closing) alternate with light content slides
//  - every slide has a graphic anchor (faint page numeral, rings, sun, rule) — not only text
import type { BulletsSlide, ChartSlide, CompareSide, CompareSlide, CoverSlide, MaterialTable, Slide, StatsSlide, TableSlide } from "../deck/types";
import { GAP_MARK } from "../deck/types";
import { tryResolve, DataRefError, resolveDataRef } from "../deck/dataref";
import { CANVAS_H, CANVAS_W, para, type Box, type Para, type Rect, type TextBox, type TextStyle } from "./boxes";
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
const pad2 = (n: number) => String(n).padStart(2, "0");
const biz = (t: Theme) => t.id === "biz";

function text(role: string, r: Rect, paras: Para[] | string, style: TextStyle, fit?: [number, number]): Box {
  return { kind: "text", role, ...r, paras: typeof paras === "string" ? [para(paras)] : paras, style, fit };
}

/** Background, kicker, title, faint page numeral and footer. Returns the body rect. */
function chrome(s: Slide, c: LayoutCtx, out: Box[], dark = false): Rect {
  const t = c.theme;
  const ink = dark ? t.onDark : t.ink;
  const mute = dark ? t.onDarkMute : t.mute;
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: dark ? t.dark : t.bg, texture: t.texture && !dark });

  // faint oversized page numeral — graphic anchor
  out.push(text("bignum", { x: 930, y: 24, w: 270, h: 150 }, pad2(c.pageNo), { font: "num", size: 132, weight: 800, color: dark ? (biz(t) ? "#1A3560" : "#2D2720") : t.numFaint, align: "right", valign: "middle", nowrap: true, lineHeight: 1 }));

  if (biz(t)) {
    out.push({ kind: "rect", role: "top-bar", x: 0, y: 0, w: CANVAS_W, h: 10, fill: t.accent });
    out.push({ kind: "rect", role: "top-bar", x: 0, y: 0, w: 220, h: 10, fill: dark ? t.accent2 : t.ink });
    out.push(text("kicker", { x: PAD, y: 44, w: 700, h: 24 }, `${c.scene ? c.scene + "　·　" : ""}${c.deckTitle}`, { font: "sans", size: 16, weight: 700, color: dark ? t.accent2 : t.accent, letterSpacing: 2, nowrap: true }, [12, 16]));
    out.push(text("title", { x: PAD, y: 78, w: 880, h: 104 }, s.title, { font: "sans", size: 44, weight: 800, color: ink, lineHeight: 1.22 }, [28, 44]));
  } else {
    out.push({ kind: "rect", role: "top-bar", x: PAD, y: 46, w: 44, h: 5, fill: t.accent });
    out.push(text("kicker", { x: PAD + 60, y: 38, w: 700, h: 24 }, `${c.scene ? c.scene + "　·　" : ""}${c.deckTitle}`, { font: "serif", size: 16, weight: 600, color: dark ? t.accent2 : t.accent, letterSpacing: 4, nowrap: true }, [12, 16]));
    out.push(text("title", { x: PAD, y: 78, w: 880, h: 104 }, s.title, { font: "serif", size: 48, weight: 800, color: ink, lineHeight: 1.2 }, [30, 48]));
  }
  // footer
  out.push({ kind: "rect", role: "rule", x: PAD, y: 672, w: 1120, h: 1, fill: dark ? (biz(t) ? "#27487D" : "#40382F") : t.line });
  out.push(text("footer", { x: PAD, y: 684, w: 800, h: 22 }, c.deckTitle, { font: biz(t) ? "sans" : "serif", size: 14, color: mute, nowrap: true }));
  const pn: Para = { runs: [{ text: pad2(c.pageNo), color: dark ? t.accent2 : t.accent, weight: 700 }, { text: ` / ${pad2(c.total)}` }] };
  out.push(text("pageno", { x: 900, y: 684, w: 300, h: 22 }, [pn], { font: biz(t) ? "sans" : "serif", size: 14, color: mute, align: "right", nowrap: true }));
  return { x: PAD, y: 204, w: 1120, h: 440 };
}

// ── cover / closing ─────────────────────────────────────────────────────────
function cover(s: CoverSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const closing = s.variant === "closing";
  const metaLine = [c.org, c.date].filter(Boolean).join("　");
  if (biz(t)) {
    out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.dark });
    if (closing) {
      out.push({ kind: "rect", role: "deco", x: 0, y: 0, w: CANVAS_W, h: 14, fill: t.accent });
      out.push({ kind: "rect", role: "deco", x: 420, y: 140, w: 440, h: 440, ellipse: true, line: { color: "#27487D", width: 2 } });
      out.push({ kind: "rect", role: "deco", x: 500, y: 220, w: 280, h: 280, ellipse: true, fill: "#1B4F9E" });
      out.push(text("title", { x: 0, y: 270, w: CANVAS_W, h: 130 }, s.title, { font: "sans", size: 96, weight: 800, color: t.onDark, align: "center", valign: "middle", letterSpacing: 12 }, [56, 96]));
      out.push(text("subtitle", { x: 0, y: 410, w: CANVAS_W, h: 40 }, [s.subtitle, c.org].filter(Boolean).join("　·　"), { font: "sans", size: 24, color: t.onDarkMute, align: "center" }));
      return out;
    }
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
    out.push(text("title", { x: 96, y: 204, w: 760, h: 200 }, s.title, { font: "sans", size: 72, weight: 800, color: t.onDark, lineHeight: 1.14, valign: "middle" }, [40, 72]));
    if (s.subtitle) out.push(text("subtitle", { x: 96, y: 426, w: 700, h: 110 }, s.subtitle, { font: "sans", size: 28, color: "#C9D8F4", lineHeight: 1.5 }, [18, 28]));
    if (metaLine) out.push(text("meta", { x: 96, y: 626, w: 700, h: 28 }, metaLine, { font: "sans", size: 18, weight: 600, color: t.onDarkMute, nowrap: true }, [12, 18]));
    return out;
  }
  // ink
  if (closing) {
    out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.dark });
    out.push({ kind: "rect", role: "deco", x: 520, y: 150, w: 240, h: 240, ellipse: true, fill: t.accent });
    out.push(text("title", { x: 0, y: 410, w: CANVAS_W, h: 120 }, s.title, { font: "serif", size: 96, weight: 800, color: t.onDark, align: "center", valign: "middle", letterSpacing: 14 }, [56, 96]));
    out.push(text("subtitle", { x: 0, y: 540, w: CANVAS_W, h: 40 }, [s.subtitle, c.org].filter(Boolean).join("　·　"), { font: "serif", size: 24, color: t.onDarkMute, align: "center" }));
    return out;
  }
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.bg, texture: true });
  out.push({ kind: "rect", role: "deco", x: 780, y: 120, w: 360, h: 360, ellipse: true, fill: t.accent });
  out.push({ kind: "rect", role: "deco", x: 1060, y: 96, w: 56, h: 56, ellipse: true, fill: t.ink });
  const sealChars = (c.org || "汇报").replace(/\s/g, "").slice(0, 2);
  out.push(text("seal-text", { x: 780, y: 230, w: 360, h: 140 }, sealChars, { font: "serif", size: 112, weight: 800, color: t.onAccent, align: "center", valign: "middle", letterSpacing: 6, nowrap: true }, [56, 112]));
  out.push({ kind: "rect", role: "deco", x: 110, y: 110, w: 56, h: 5, fill: t.accent });
  if (s.kicker) out.push(text("kicker", { x: 110, y: 130, w: 600, h: 30 }, s.kicker, { font: "serif", size: 20, weight: 600, color: t.accent, letterSpacing: 8, nowrap: true }, [14, 20]));
  out.push(text("title", { x: 106, y: 176, w: 660, h: 250 }, s.title, { font: "serif", size: 68, weight: 800, color: t.ink, lineHeight: 1.16, valign: "middle" }, [40, 68]));
  if (s.subtitle) out.push(text("subtitle", { x: 110, y: 470, w: 600, h: 120 }, s.subtitle, { font: "serif", size: 26, color: t.body, lineHeight: 1.6 }, [18, 26]));
  if (metaLine) out.push(text("meta", { x: 110, y: 630, w: 640, h: 28 }, metaLine, { font: "serif", size: 18, color: t.mute, nowrap: true }, [12, 18]));
  out.push({ kind: "rect", role: "rule", x: 1176, y: 110, w: 1, h: 420, fill: t.line });
  out.push(text("vertical", { x: 1190, y: 110, w: 36, h: 420 }, `${c.scene || "汇报"} · 结论先行`, { font: "serif", size: 22, weight: 600, color: t.mute, letterSpacing: 10, vertical: true }));
  return out;
}

// ── bullets: column cards with oversized numerals ───────────────────────────
function bullets(s: BulletsSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const pts = s.points.slice(0, 4);
  const n = Math.max(1, pts.length);
  const gap = 28;
  const cw = (B.w - (n - 1) * gap) / n;
  const h = B.h - 12;
  pts.forEach((p, i) => {
    const x = B.x + i * (cw + gap);
    const y = B.y + 6;
    if (biz(t)) {
      out.push({ kind: "rect", role: "card", x, y, w: cw, h, fill: i === 0 ? t.accent : t.band, radius: 14 });
    } else {
      out.push({ kind: "rect", role: "card", x, y, w: cw, h, fill: i === 0 ? t.accent : "#FBF7EE", radius: 4, line: i === 0 ? undefined : { color: t.line, width: 1 } });
    }
    const first = i === 0;
    const numColor = first ? t.onAccentMute : biz(t) ? t.accent2 : t.accent2;
    const headColor = first ? t.onAccent : t.ink;
    const bodyColor = first ? t.onAccentMute : t.body;
    out.push(text("badge-no", { x: x + 32, y: y + 24, w: 160, h: 78 }, pad2(i + 1), { font: "num", size: 64, weight: 800, color: numColor, nowrap: true, lineHeight: 1 }));
    out.push({ kind: "rect", role: "rule", x: x + 32, y: y + 112, w: 44, h: 4, fill: first ? t.onAccent : t.accent });
    const headH = p.body ? Math.round(h * 0.38) : h - 150;
    out.push(text("point-head", { x: x + 32, y: y + 132, w: cw - 64, h: headH }, p.head, { font: t.titleFont, size: 32, weight: 700, color: headColor, lineHeight: 1.3 }, [20, 32]));
    if (p.body) out.push(text("point-body", { x: x + 32, y: y + 132 + headH + 10, w: cw - 64, h: h - 132 - headH - 40 }, p.body, { font: "sans", size: 22, color: bodyColor, lineHeight: 1.5 }, [15, 22]));
  });
  return out;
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
    const gap0 = it.value.includes(GAP_MARK);
    const color = gap0 ? "#7C8AA3" : i === 0 ? (biz(t) ? "#FFFFFF" : t.accent2) : t.onDark;
    const runs = gap0 ? [{ text: it.value }] : [{ text: it.value }, ...(it.unit ? [{ text: it.unit, scale: 0.42, weight: 700 as const, color: t.accent2 }] : [])];
    out.push(text("stat-value", { x, y: y + 30, w: w - 10, h: 150 }, [{ runs }], { font: gap0 ? "sans" : "num", size: gap0 ? 44 : 132, weight: gap0 ? 600 : 800, color, lineHeight: 1.0, valign: gap0 ? "middle" : "bottom", letterSpacing: gap0 ? 0 : -2, nowrap: true }, gap0 ? undefined : [48, 132]));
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
    if (sd.tag) out.push(text("col-tag", { x: x + colW - 36 - 150, y: y + 14, w: 150, h: 60 }, sd.tag, { font: "num", size: 40, weight: 800, color: left ? t.onAccent : t.accent2, align: "right", valign: "middle", nowrap: true }, [20, 40]));
    out.push(text("col-items", { x: x + 36, y: y + headH + 28, w: colW - 72, h: h - headH - 52 }, sd.items.slice(0, 6).map((it) => para(it, { bullet: true })), { font: "sans", size: 25, color: t.body, lineHeight: 1.45, paraGap: 16 }, [16, 25]));
  };
  side(s.left, B.x, true);
  side(s.right, B.x + colW + 56, false);
  out.push({ kind: "rect", role: "vs", x: B.x + colW - 4, y: y + headH / 2 - 28 + 2, w: 64, h: 56, ellipse: true, fill: t.bg, line: { color: t.line, width: 2 } });
  out.push(text("vs-text", { x: B.x + colW - 4, y: y + headH / 2 - 28 + 2, w: 64, h: 56 }, "VS", { font: "num", size: 22, weight: 800, color: t.ink, align: "center", valign: "middle", nowrap: true }));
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
    out.push(text("take-value", { x: x + 32, y: y + 96, w: w - 64, h: 100 }, tk.value, { font: "num", size: 76, weight: 800, color: t.onAccent, lineHeight: 1.05, nowrap: true }, [36, 76]));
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
