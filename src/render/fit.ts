// Text auto-fit: pick the largest integer font size in [min, max] whose
// measured height fits the box. The chosen size is reused verbatim by the
// PPTX exporter, so preview and export share one typographic decision.
import { paraText, type Box, type Para, type TextBox, type TextStyle } from "./boxes";
import { layoutSlide, type LayoutCtx } from "./layout";
import type { Slide } from "../deck/types";

/** Returns the rendered height (px) of paragraphs at a style, wrapped to width. */
export type Measurer = (paras: Para[], style: TextStyle, width: number) => number;

/** Rough measurer for tests / node: CJK ≈ 1em, Latin/digits ≈ 0.56em per glyph. */
export const approxMeasurer: Measurer = (paras, style, width) => {
  const lh = style.size * (style.lineHeight ?? 1.3);
  if (style.vertical) {
    const longest = Math.max(...paras.map((p) => [...paraText(p)].length));
    return longest * (style.size + (style.letterSpacing ?? 0));
  }
  if (style.nowrap) {
    let w = 0;
    for (const p of paras) for (const r of p.runs) for (const ch of r.text) w += (/[　-鿿＀-￯]/.test(ch) ? 1 : 0.56) * style.size * (r.scale ?? 1) + (style.letterSpacing ?? 0);
    return w > width ? Number.POSITIVE_INFINITY : lh * paras.length;
  }
  let h = 0;
  for (const p of paras) {
    let lineW = 0;
    let lines = 1;
    for (const r of p.runs) {
      const size = style.size * (r.scale ?? 1);
      for (const ch of r.text) {
        const cw = (/[　-鿿＀-￯]/.test(ch) ? size : size * 0.56) + (style.letterSpacing ?? 0);
        if (lineW + cw > width - (p.bullet ? style.size * 1.1 : 0) && lineW > 0) {
          lines++;
          lineW = 0;
        }
        lineW += cw;
      }
    }
    h += lines * lh + (style.paraGap ?? 0);
  }
  return h - (style.paraGap ?? 0);
};

export function fitBox(b: TextBox, measure: Measurer): TextBox {
  // Vertical text: the measurer returns the column length, compared against the box height.
  const fits = (size: number) => measure(b.paras, { ...b.style, size }, b.w) <= b.h + 0.5;
  if (!b.fit) return { ...b, overflow: !fits(b.style.size) };
  const [min, max] = b.fit;
  if (fits(max)) return { ...b, style: { ...b.style, size: max }, overflow: false };
  let lo = min;
  let hi = max;
  if (!fits(lo)) return { ...b, style: { ...b.style, size: min }, overflow: true };
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return { ...b, style: { ...b.style, size: lo }, overflow: false };
}

export interface BuiltSlide {
  boxes: Box[];
  /** Roles of text boxes that still overflow at their minimum size. */
  overflow: string[];
}

/** layout + fit + post-fit adjustments (title accent bar follows the fitted title size). */
export function buildSlide(slide: Slide, ctx: LayoutCtx, measure: Measurer): BuiltSlide {
  const boxes = layoutSlide(slide, ctx).map((b) => (b.kind === "text" ? fitBox(b, measure) : b));
  const title = boxes.find((b): b is TextBox => b.kind === "text" && b.role === "title");
  const bar = boxes.find((b) => b.kind === "rect" && b.role === "title-bar");
  if (title && bar) {
    const lh = title.style.size * (title.style.lineHeight ?? 1.25);
    bar.h = Math.round(title.style.size * 0.95);
    bar.y = Math.round(title.y + (lh - bar.h) / 2);
  }
  const overflow = boxes.filter((b): b is TextBox => b.kind === "text" && !!b.overflow).map((b) => b.role);
  return { boxes, overflow };
}
