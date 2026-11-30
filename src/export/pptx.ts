// Native, editable PPTX from the same positioned boxes the preview renders.
// Text = text boxes, charts = native charts, tables = native tables, notes = speaker notes.
// 1280×720 px canvas ↔ 13.333×7.5 in (LAYOUT_WIDE): 96 px per inch, font pt = px × 0.75.
import type PptxGenJS from "pptxgenjs";
import type { Deck } from "../deck/types";
import type { Box, Para, TextBox } from "../render/boxes";
import { pptxFont, THEMES, type Theme } from "../render/theme";
import { barWidth, chartSeries, constantValue, fmtCell, fmtValue, LABEL_PX, niceAxis, PLOT, refLineSegments } from "../render/chart";
import type { BuiltSlide } from "../render/fit";

const IN = (px: number) => px / 96;
const PT = (px: number) => Math.round(px * 0.75 * 10) / 10;
const C = (hex: string) => hex.replace("#", "").toUpperCase();
/** PowerPoint's single line spacing ≈ 1.2 em, CSS line-height is in em. */
const LINE_MULT = (lh: number) => Math.round((lh / 1.2) * 100) / 100;
/** Office fonts render glyphs a touch wider than the browser fonts used for fitting
 *  (most noticeably digits/Latin in Microsoft YaHei vs PingFang): keep a safety margin. */
const SAFETY = 0.96;
function safetyFor(text: string, nowrap?: boolean): number {
  const chars = [...text.replace(/\s/g, "")];
  const latin = chars.filter((c) => !/[　-鿿＀-￯]/.test(c)).length;
  const ratio = chars.length ? latin / chars.length : 0;
  return (ratio > 0.5 ? 0.9 : SAFETY) * (nowrap ? 0.97 : 1);
}

export interface ExportInput {
  deck: Deck;
  built: BuiltSlide[];
}

/** Strip characters that are illegal in XML 1.0 (pasted text may contain them) — PowerPoint would offer to "repair" the file. */
// eslint-disable-next-line no-control-regex
const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
function scrub<T>(v: T): T {
  if (typeof v === "string") return v.replace(XML_BAD, "") as unknown as T;
  if (Array.isArray(v)) return v.map(scrub) as unknown as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, scrub(x)])) as T;
  return v;
}

export async function exportPptx(input: ExportInput, Pptx?: typeof PptxGenJS): Promise<Uint8Array> {
  const { deck, built } = scrub(input);
  const Ctor = Pptx ?? (await import("pptxgenjs")).default;
  const pptx = new Ctor();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  pptx.author = deck.meta.org ?? "";
  pptx.company = deck.meta.org ?? "";
  pptx.subject = deck.thesis ?? "";
  pptx.theme = { headFontFace: "Microsoft YaHei", bodyFontFace: "Microsoft YaHei" };
  const theme = THEMES[deck.theme];

  deck.slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    // Background comes from the slide's own bg box (dark stats / cover / closing slides differ).
    const bg = (built[i]?.boxes ?? []).find((b) => b.kind === "rect" && b.role === "bg");
    slide.background = { color: C(bg && bg.kind === "rect" && bg.fill ? bg.fill : theme.bg) };
    for (const b of built[i]?.boxes ?? []) drawBox(pptx, slide, b, theme);
    if (s.notes) slide.addNotes(s.notes);
  });

  return (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
}

type Slide = ReturnType<PptxGenJS["addSlide"]>;

function drawBox(pptx: PptxGenJS, slide: Slide, b: Box, theme: Theme) {
  switch (b.kind) {
    case "rect": {
      if (b.role === "bg") return; // slide background already set
      const shape = b.ellipse ? pptx.ShapeType.ellipse : b.radius ? pptx.ShapeType.roundRect : b.h === 0 ? pptx.ShapeType.line : pptx.ShapeType.rect;
      const opts: PptxGenJS.ShapeProps = {
        x: IN(b.x),
        y: IN(b.y),
        w: IN(b.w),
        h: IN(Math.max(b.h, 0)),
        fill: b.fill ? { color: C(b.fill) } : { type: "none" },
        line: b.line ? { color: C(b.line.color), width: b.line.width * 0.75, dashType: b.line.dash ? "dash" : "solid" } : { type: "none" },
        rotate: b.rotate,
      };
      if (b.radius && !b.ellipse) opts.rectRadius = Math.min(0.5, b.radius / Math.min(b.w, b.h || 1));
      slide.addShape(shape, opts);
      return;
    }
    case "text":
      drawText(slide, b, theme);
      return;
    case "chart":
      drawChart(pptx, slide, b, theme);
      return;
    case "table":
      drawTable(slide, b, theme);
      return;
    case "missing":
      slide.addText(`⚠ ${b.message}`, { x: IN(b.x), y: IN(b.y), w: IN(b.w), h: IN(b.h), align: "center", valign: "middle", fontFace: "Microsoft YaHei", fontSize: 18, color: C(theme.mute), lang: "zh-CN", line: { color: C(theme.line), dashType: "dash", width: 1 } });
      return;
  }
}

function runsOf(p: Para, b: TextBox, theme: Theme, last: boolean): PptxGenJS.TextProps[] {
  const size = b.style.size * safetyFor(b.paras.map((x) => x.runs.map((r) => r.text).join("")).join(""), b.style.nowrap);
  return p.runs.map((r, k) => ({
    text: r.text,
    options: {
      fontFace: pptxFont(r.font ?? b.style.font, theme),
      fontSize: PT(size * (r.scale ?? 1)),
      color: C(r.color ?? b.style.color),
      bold: (r.weight ?? b.style.weight ?? 400) >= 600,
      lang: "zh-CN",
      breakLine: k === p.runs.length - 1 && !last,
      ...(k === 0 && p.bullet ? { bullet: { code: "25CF", indent: PT(b.style.size * 1.1) } } : {}),
      ...(k === 0 && b.style.paraGap && !last ? { paraSpaceAfter: PT(b.style.paraGap) } : {}),
    },
  }));
}

function drawText(slide: Slide, b: TextBox, theme: Theme) {
  const parts = b.paras.flatMap((p, i) => runsOf(p, b, theme, i === b.paras.length - 1));
  if (!parts.length) return;
  slide.addText(parts, {
    x: IN(b.x),
    y: IN(b.y),
    w: IN(b.w),
    h: IN(b.h),
    margin: 0,
    align: b.style.align ?? "left",
    valign: b.style.valign ?? "top",
    lineSpacingMultiple: LINE_MULT(b.style.lineHeight ?? 1.3),
    charSpacing: b.style.letterSpacing ? PT(b.style.letterSpacing) : undefined,
    vert: b.style.vertical ? "eaVert" : undefined,
    rotate: b.rotate,
    fit: "none",
    wrap: !b.style.nowrap,
    lang: "zh-CN",
  });
}

function drawChart(pptx: PptxGenJS, slide: Slide, b: Extract<Box, { kind: "chart" }>, theme: Theme) {
  const { main, ref } = chartSeries(b.data, b.line);
  const labels = b.data.categories;
  const vals = main.values.map((v) => v ?? 0);
  // Keep the decimals the preview shows (up to 2) instead of rounding 12.6 to 13.
  const dec = Math.min(2, Math.max(0, ...vals.map((v) => (Number.isInteger(v) ? 0 : (String(Math.round(v * 100) / 100).split(".")[1] ?? "").length))));
  const fmt = main.percent ? `0${dec ? "." + "0".repeat(dec) : ""}"%"` : `#,##0${dec ? "." + "0".repeat(dec) : ""}`;
  const common: PptxGenJS.IChartOpts = {
    x: IN(b.x),
    y: IN(b.y),
    w: IN(b.w),
    h: IN(b.h),
    showLegend: false,
    catAxisLabelColor: C(theme.mute),
    valAxisLabelColor: C(theme.mute),
    catAxisLabelFontFace: "Microsoft YaHei",
    valAxisLabelFontFace: "Microsoft YaHei",
    catAxisLabelFontSize: 13,
    valAxisLabelFontSize: 12,
    catAxisLineShow: false,
    valAxisLineShow: false,
    valGridLine: { color: C(theme.line), style: "solid", size: 1 },
    valAxisLabelFormatCode: fmt,
    dataLabelFontFace: "Microsoft YaHei",
    dataLabelFontSize: PT(LABEL_PX),
    dataLabelFontBold: true,
    dataLabelColor: C(theme.ink),
    altText: `${b.data.tableName}：${main.name}`,
    lang: "zh-CN",
  };

  if (b.type === "pie") {
    slide.addChart(pptx.ChartType.doughnut, [{ name: main.name, labels, values: vals.map((v) => Math.max(0, v)) }], {
      ...common,
      holeSize: 56,
      showPercent: true,
      showValue: false,
      showLegend: true,
      legendPos: "r",
      legendFontSize: 14,
      legendColor: C(theme.ink),
      chartColors: theme.palette.map(C),
      dataLabelColor: "FFFFFF",
    });
    return;
  }

  const axis = niceAxis([...vals, ...(ref?.values.map((v) => v ?? 0) ?? [])]);
  const scale = { valAxisMinVal: axis.min, valAxisMaxVal: axis.max, valAxisMajorUnit: axis.step };
  // Pin the inner plot area to the same insets the SVG preview uses, so overlays line up exactly.
  const plotW = b.w - PLOT.left - PLOT.right;
  const plotH = b.h - PLOT.top - PLOT.bottom;
  const layout = { x: PLOT.left / b.w, y: PLOT.top / b.h, w: plotW / b.w, h: plotH / b.h };
  const yOf = (v: number) => b.y + PLOT.top + plotH * (1 - (v - axis.min) / (axis.max - axis.min));

  if (b.type === "line") {
    slide.addChart(pptx.ChartType.line, [{ name: main.name, labels, values: vals }], {
      ...common, ...scale, layout,
      chartColors: [C(theme.accent)], lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 9,
      showValue: true, dataLabelPosition: "t", dataLabelFormatCode: fmt,
    });
    return;
  }

  // Bar: one series, per-bar colours (muted + highlighted), value labels above the bars.
  const hl = b.highlight ? labels.indexOf(b.highlight) : -1;
  const bw = barWidth(plotW, labels.length);
  const slot = plotW / Math.max(1, labels.length);
  const gapPct = Math.max(0, Math.min(500, Math.round((slot / bw - 1) * 100)));
  const refConst = ref ? constantValue(ref.values) : null;
  if (refConst != null) {
    // Constant reference (e.g. monthly target): a dashed line across the whole plot, drawn beneath the
    // chart and broken where it would cross a value label, so numbers stay readable.
    const yy = yOf(refConst);
    const bars = vals.map((v, i) => ({ cx: b.x + PLOT.left + slot * (i + 0.5), top: yOf(v), text: fmtValue(main.values[i], main.percent) }));
    for (const [a, z] of refLineSegments(b.x + PLOT.left, b.x + PLOT.left + plotW, yy, bars)) {
      slide.addShape(pptx.ShapeType.line, { x: IN(a), y: IN(yy), w: IN(z - a), h: 0, line: { color: C(theme.ink), width: 1.5, dashType: "dash", transparency: 35 } });
    }
  }
  const barOpts: PptxGenJS.IChartOpts = {
    barDir: "col",
    barGrouping: "clustered",
    barGapWidthPct: gapPct,
    chartColors: hl >= 0 ? labels.map((_, i) => C(i === hl ? theme.accent : theme.muted)) : [C(theme.accent)],
    showValue: true,
    // pptxgenjs drops "outEnd" for clustered bars (inverted check); omitting it gives Office's default: outside end.
    dataLabelFormatCode: fmt,
  };
  const barData = [{ name: main.name, labels, values: vals }];
  if (ref && refConst == null) {
    // Varying reference: keep it as a native line series (pptxgenjs takes options as the 2nd arg for combos).
    const multi: PptxGenJS.IChartMulti[] = [
      { type: pptx.ChartType.bar, data: barData, options: barOpts },
      { type: pptx.ChartType.line, data: [{ name: ref.name, labels, values: ref.values.map((v) => v ?? 0) }], options: { chartColors: [C(theme.ink)], lineSize: 2, lineDash: "dash", lineDataSymbol: "none", showValue: false } },
    ];
    slide.addChart(multi, { ...common, ...scale, layout } as unknown as unknown[]);
  } else {
    slide.addChart(pptx.ChartType.bar, barData, { ...common, ...scale, layout, ...barOpts });
  }
}

function drawTable(slide: Slide, b: Extract<Box, { kind: "table" }>, theme: Theme) {
  const numeric = b.data.headers.map((_, k) => k > 0 && b.data.series[k - 1]?.values.some((v) => v != null));
  const firstW = b.w * (b.data.headers.length > 3 ? 0.28 : 0.34);
  const restW = (b.w - firstW) / Math.max(1, b.data.headers.length - 1);
  const size = PT(b.fontSize * SAFETY);
  const font = "Microsoft YaHei";
  const bottom = (color: string, pt: number): [PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps] => [{ type: "none" }, { type: "none" }, { type: "solid", pt, color: C(color) }, { type: "none" }];
  const header: PptxGenJS.TableCell[] = b.data.headers.map((h, k) => ({
    text: h,
    options: { bold: true, color: C(b.headInk), fill: { color: C(b.headFill) }, fontSize: PT(b.fontSize * 0.8 * SAFETY), fontFace: theme.id === "ink" ? "SimSun" : font, align: numeric[k] ? "right" : "left", border: [{ type: "none" }, { type: "none" }, { type: "none" }, { type: "none" }], lang: "zh-CN" },
  }));
  const rows: PptxGenJS.TableCell[][] = b.data.cells.map((row, r) => {
    const hl = !!b.highlight && b.data.categories[r] === b.highlight;
    const fill = hl ? { color: C(b.hlFill) } : undefined;
    return row.map((cell, k) => ({
      text: fmtCell(cell),
      options: { bold: hl, color: C(hl ? theme.accent : theme.ink), fontSize: size, fontFace: font, align: numeric[k] ? "right" : "left", border: bottom(theme.line, 0.75), fill, lang: "zh-CN" },
    }));
  });
  slide.addTable([header, ...rows], {
    x: IN(b.x),
    y: IN(b.y),
    w: IN(b.w),
    colW: [IN(firstW), ...b.data.headers.slice(1).map(() => IN(restW))],
    rowH: IN(b.rowH),
    valign: "middle",
    margin: [0, 0.12, 0, 0.12],
    fontFace: font,
    fontSize: size,
  });
}
