// Browser measurer: renders paragraphs into a hidden element with the exact
// CSS used by SlideView and reads its height. Results are memoised.
import type { Measurer } from "./fit";
import { paraText, type Para, type TextStyle } from "./boxes";
import { CSS_FONTS } from "./theme";

let host: HTMLDivElement | null = null;
const cache = new Map<string, number>();

function ensureHost(): HTMLDivElement {
  if (host && host.isConnected) return host;
  host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none;contain:layout style;";
  document.body.appendChild(host);
  return host;
}

/** Shared by SlideView so measurement and rendering use identical CSS. */
export function textCss(style: TextStyle): string {
  return [
    `font-family:${CSS_FONTS[style.font]}`,
    `font-size:${style.size}px`,
    `font-weight:${style.weight ?? 400}`,
    `line-height:${style.lineHeight ?? 1.3}`,
    `letter-spacing:${style.letterSpacing ?? 0}px`,
    style.vertical ? "writing-mode:vertical-rl" : "",
    style.nowrap ? "white-space:nowrap" : "white-space:pre-wrap",
    style.nowrap ? "" : "word-break:break-word",
    style.nowrap ? "" : "overflow-wrap:anywhere",
  ]
    .filter(Boolean)
    .join(";");
}

export const domMeasurer: Measurer = (paras: Para[], style: TextStyle, width: number) => {
  const key = `${width}|${JSON.stringify(style)}|${paras.map((p) => (p.bullet ? "•" : "") + p.runs.map((r) => `${r.scale ?? 1}:${r.text}`).join("\u0001")).join("\u0002")}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const el = ensureHost();
  const box = document.createElement("div");
  box.style.cssText = `${textCss(style)};${style.vertical ? "height:auto;width:auto" : style.nowrap ? "width:max-content" : `width:${width}px`}`;
  paras.forEach((p, i) => {
    const pe = document.createElement("p");
    pe.style.cssText = `margin:0 0 ${i < paras.length - 1 ? style.paraGap ?? 0 : 0}px;${p.bullet ? `padding-left:${style.size * 1.1}px` : ""}`;
    for (const r of p.runs) {
      const span = document.createElement("span");
      if (r.scale) span.style.fontSize = `${style.size * r.scale}px`;
      if (r.weight) span.style.fontWeight = String(r.weight);
      span.textContent = r.text;
      pe.appendChild(span);
    }
    if (!paraText(p)) pe.textContent = "​";
    box.appendChild(pe);
  });
  el.appendChild(box);
  // For vertical text (writing-mode: vertical-rl, height:auto) this is the column length.
  // Single-line text that is wider than the box does not fit at all.
  const rect = box.getBoundingClientRect();
  const h = style.nowrap && rect.width > width + 0.5 ? Number.POSITIVE_INFINITY : rect.height;
  el.removeChild(box);
  cache.set(key, h);
  if (cache.size > 4000) cache.clear();
  return h;
};
