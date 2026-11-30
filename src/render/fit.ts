// Text auto-fit: pick the largest integer font size in [min, max] whose
// measured height fits the box. The chosen size is reused verbatim by the
// PPTX exporter, so preview and export share one typographic decision.
import { paraText, type Box, type Para, type Run, type TextBox, type TextStyle } from "./boxes";
import { layoutSlide, type LayoutCtx } from "./layout";
import type { Slide } from "../deck/types";

/** Returns the rendered height (px) of paragraphs at a style, wrapped to width. */
export type Measurer = (paras: Para[], style: TextStyle, width: number) => number;

/** Gap-placeholder chip geometry (em of the run's font size), shared by the DOM measurer and SlideView. */
export const GAP_CHIP = { padEm: 0.3, marginEm: 0.1, radiusEm: 0.22 };
/** Extra horizontal space a gap chip takes beyond its glyphs, in px. */
export const gapChipExtra = (r: Run, size: number) => (r.gap ? 2 * (GAP_CHIP.padEm + GAP_CHIP.marginEm) * size * (r.scale ?? 1) : 0);

/** Rough measurer for tests / node: CJK ≈ 1em, Latin/digits ≈ 0.56em per glyph. */
export const approxMeasurer: Measurer = (paras, style, width) => {
  const lh = style.size * (style.lineHeight ?? 1.3);
  if (style.vertical) {
    const longest = Math.max(...paras.map((p) => [...paraText(p)].length));
    return longest * (style.size + (style.letterSpacing ?? 0));
  }
  if (style.nowrap) {
    let w = 0;
    for (const p of paras) for (const r of p.runs) w += gapChipExtra(r, style.size);
    for (const p of paras) for (const r of p.runs) for (const ch of r.text) w += (/[　-鿿＀-￯]/.test(ch) ? 1 : 0.56) * style.size * (r.scale ?? 1) + (style.letterSpacing ?? 0);
    return w > width ? Number.POSITIVE_INFINITY : lh * paras.length;
  }
  let h = 0;
  for (const p of paras) {
    let lineW = 0;
    let lines = 1;
    for (const r of p.runs) {
      const size = style.size * (r.scale ?? 1);
      const glyph = (ch: string) => (/[　-鿿＀-￯]/.test(ch) ? size : size * 0.56) + (style.letterSpacing ?? 0);
      // a gap chip never breaks (white-space:nowrap): it wraps as one unit
      const units = r.gap ? [[...r.text].reduce((w, ch) => w + glyph(ch), gapChipExtra(r, style.size))] : [...r.text].map(glyph);
      for (const cw of units) {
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

/** Sibling boxes that share one font size after fitting (cards/rows/columns read as a set). */
const UNIFORM_ROLES = ["point-head", "point-body", "stat-value", "stat-label", "stat-caption", "col-head", "col-items", "recap", "ask"];

function unify(boxes: Box[], role: string): Box[] {
  const sized = boxes.filter((b): b is TextBox => b.kind === "text" && b.role === role && !!b.fit);
  if (sized.length < 2) return boxes;
  const size = Math.min(...sized.map((b) => b.style.size));
  return boxes.map((b) => (b.kind === "text" && b.role === role && b.fit ? { ...b, style: { ...b.style, size } } : b));
}

/**
 * Flow: a "*-head" box immediately followed by its "*-body" box (same x) shrinks to its fitted
 * height and the body moves up to follow it, taking the freed space (then re-fits).
 */
function flow(boxes: Box[], measure: Measurer): Box[] {
  const out = boxes.slice();
  for (let i = 0; i + 1 < out.length; i++) {
    const head = out[i];
    const body = out[i + 1];
    if (head.kind !== "text" || body.kind !== "text" || head.overflow) continue;
    if (!head.role.endsWith("-head") || body.role !== head.role.replace(/-head$/, "-body") || body.x !== head.x) continue;
    const used = Math.ceil(measure(head.paras, head.style, head.w));
    if (!Number.isFinite(used) || used >= head.h) continue;
    const delta = head.h - used;
    out[i] = { ...head, h: used };
    out[i + 1] = fitBox({ ...body, y: body.y - delta, h: body.h + delta }, measure);
  }
  return out;
}

/** layout + fit + post-fit adjustments (uniform sibling sizes, head → body flow). */
export function buildSlide(slide: Slide, ctx: LayoutCtx, measure: Measurer): BuiltSlide {
  let boxes = layoutSlide(slide, ctx).map((b) => (b.kind === "text" ? fitBox(b, measure) : b));
  for (const r of UNIFORM_ROLES) if (!r.endsWith("-body")) boxes = unify(boxes, r);
  boxes = flow(boxes, measure);
  for (const r of UNIFORM_ROLES) if (r.endsWith("-body")) boxes = unify(boxes, r);
  const overflow = boxes.filter((b): b is TextBox => b.kind === "text" && !!b.overflow).map((b) => b.role);
  return { boxes, overflow };
}
