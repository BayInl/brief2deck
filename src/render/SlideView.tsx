// HTML renderer for positioned boxes. Pure presentation: no layout decisions here.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { CSSProperties, JSX } from "preact";
import { CANVAS_H, CANVAS_W, type Box, type Para, type TextBox } from "./boxes";
import { gapChipCss, runCss, textCss } from "./measure-dom";
import { CSS_FONTS, type Theme } from "./theme";
import { barWidth, belowRef, chartSeries, constantValue, fmtCell, fmtValue, LABEL_PX, niceAxis, PLOT, refLineSegments, unitFromHeader } from "./chart";
import { extractNumbers } from "../material/numbers";
import { GAP_MARK } from "../deck/types";
import type { SlideVerification } from "../deck/verify";

export interface SlideViewProps {
  boxes: Box[];
  theme: Theme;
  proof?: boolean;
  verification?: SlideVerification;
  /** Fixed render width in CSS px; when omitted the slide fills its container. */
  width?: number;
  class?: string;
}

export function SlideView({ boxes, theme, proof, verification, width, class: cls }: SlideViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(width ?? 0);
  useLayoutEffect(() => {
    if (width) return setW(width);
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [width]);
  const scale = w / CANVAS_W;
  return (
    <div ref={wrap} class={`slide-frame ${cls ?? ""}`} style={{ width: width ? `${width}px` : "100%", height: `${CANVAS_H * scale}px` }}>
      {w > 0 && (
        <div class={`slide-canvas t-${theme.id}${proof ? " proof" : ""}`} style={{ width: `${CANVAS_W}px`, height: `${CANVAS_H}px`, transform: `scale(${scale})` }}>
          {boxes.map((b, i) => (
            <BoxView key={i} b={b} theme={theme} proof={!!proof} verification={verification} />
          ))}
        </div>
      )}
    </div>
  );
}

const pos = (b: { x: number; y: number; w: number; h: number }): CSSProperties => ({ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });

function BoxView({ b, theme, proof, verification }: { b: Box; theme: Theme; proof: boolean; verification?: SlideVerification }) {
  switch (b.kind) {
    case "rect": {
      const st: CSSProperties = { ...pos(b) };
      if (b.fill) st.background = b.fill;
      if (b.line) {
        if (b.h === 0) st.borderTop = `${b.line.width}px ${b.line.dash ? "dashed" : "solid"} ${b.line.color}`;
        else st.border = `${b.line.width}px ${b.line.dash ? "dashed" : "solid"} ${b.line.color}`;
        st.boxSizing = "border-box";
      }
      if (b.ellipse) st.borderRadius = "50%";
      else if (b.radius) st.borderRadius = `${b.radius}px`;
      if (b.rotate) st.transform = `rotate(${b.rotate}deg)`;
      return <div class={`bx bx-rect${b.texture ? " bx-texture" : ""}`} style={st} />;
    }
    case "text":
      return <TextView b={b} theme={theme} proof={proof} verification={verification} />;
    case "chart":
      return (
        <div class="bx" style={pos(b)}>
          <ChartSvg b={b} theme={theme} />
        </div>
      );
    case "table":
      return <TableView b={b} theme={theme} proof={proof} />;
    case "missing":
      return (
        <div class="bx bx-missing" style={{ ...pos(b), borderColor: theme.line, color: theme.mute }}>
          <span>⚠ {b.message}</span>
        </div>
      );
  }
}

function TextView({ b, theme, proof, verification }: { b: TextBox; theme: Theme; proof: boolean; verification?: SlideVerification }) {
  const s = b.style;
  const justify = s.valign === "bottom" ? "flex-end" : s.valign === "middle" ? "center" : "flex-start";
  const css = `${textCss(s)};color:${s.color};text-align:${s.align ?? "left"};justify-content:${justify};${b.rotate ? `transform:rotate(${b.rotate}deg);` : ""}`;
  return (
    <div class={`bx bx-text${b.overflow ? " bx-overflow" : ""}`} data-role={b.role} style={`${css};left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`}>
      {b.paras.map((p, i) => (
        <ParaView key={i} p={p} style={s} theme={theme} last={i === b.paras.length - 1} proof={proof} verification={verification} />
      ))}
    </div>
  );
}

function ParaView({ p, style, theme, last, proof, verification }: { p: Para; style: TextBox["style"]; theme: Theme; last: boolean; proof: boolean; verification?: SlideVerification }) {
  return (
    <p style={{ margin: 0, marginBottom: last ? 0 : `${style.paraGap ?? 0}px`, paddingLeft: p.bullet ? `${style.size * 1.1}px` : undefined, position: "relative" }}>
      {p.bullet && <span class="bx-dot" style={{ top: `${style.size * ((style.lineHeight ?? 1.3) / 2) - 5}px` }} />}
      {p.runs.map((r, i) =>
        r.gap ? (
          // material-gap placeholder: amber fill-in chip (same padding the measurer accounts for)
          <span key={i} class="bx-gap" title="材料中未提供，请补充" style={[runCss(r, style), gapChipCss(theme.gapFill, theme.gapInk)].filter(Boolean).join(";")}>
            {r.text}
          </span>
        ) : (
          <span key={i} style={[runCss(r, style), r.color ? `color:${r.color}` : ""].filter(Boolean).join(";") || undefined}>
            {proof ? markNumbers(r.text, verification) : r.text}
          </span>
        ),
      )}
    </p>
  );
}

/** Wrap numbers (and gap marks) with proof-view spans. */
export function markNumbers(text: string, v?: SlideVerification): (string | JSX.Element)[] {
  const marks: { i: number; len: number; cls: string; title?: string }[] = [];
  for (const n of extractNumbers(text)) {
    const c = v?.byRaw.get(n.raw);
    if (c) marks.push({ i: n.index, len: n.raw.length, cls: c.verdict, title: c.why ?? c.source });
  }
  let gi = text.indexOf(GAP_MARK);
  while (gi >= 0) {
    marks.push({ i: gi, len: GAP_MARK.length, cls: "u", title: "材料中未提供" });
    gi = text.indexOf(GAP_MARK, gi + 1);
  }
  if (!marks.length) return [text];
  marks.sort((a, b) => a.i - b.i);
  const out: (string | JSX.Element)[] = [];
  let at = 0;
  marks.forEach((m, k) => {
    if (m.i < at) return;
    if (m.i > at) out.push(text.slice(at, m.i));
    out.push(
      <span key={k} class={`num ${m.cls}`} title={m.title}>
        {text.slice(m.i, m.i + m.len)}
      </span>,
    );
    at = m.i + m.len;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// ── Charts (SVG) ─────────────────────────────────────────────────────────────
function ChartSvg({ b, theme }: { b: Extract<Box, { kind: "chart" }>; theme: Theme }) {
  const { main, ref } = chartSeries(b.data, b.line);
  const cats = b.data.categories;
  const W = b.w;
  const H = b.h;
  // PPTX data labels use Microsoft YaHei: the preview labels use the same (sans) stack.
  const font = CSS_FONTS.sans;
  if (b.type === "pie") return <PieSvg b={b} theme={theme} />;
  const vals = main.values.map((v) => v ?? 0);
  const axis = niceAxis([...vals, ...(ref?.values.map((v) => v ?? 0) ?? [])]);
  const { left, right, top, bottom } = PLOT;
  const ph = H - top - bottom;
  const pw = W - left - right;
  const y = (v: number) => top + ph - ((v - axis.min) / (axis.max - axis.min)) * ph;
  const slot = pw / Math.max(1, cats.length);
  const bw = barWidth(pw, cats.length);
  const refConst = ref ? constantValue(ref.values) : null;
  const cx = (i: number) => left + slot * i + slot / 2;
  const labelY = (v: number) => y(v) - 8;
  const segs =
    refConst != null && b.type === "bar"
      ? refLineSegments(left, W - right, y(refConst), vals.map((v, i) => ({ cx: cx(i), top: y(v), text: fmtValue(main.values[i], main.percent) })))
      : refConst != null
        ? [[left, W - right] as [number, number]]
        : [];
  const hl = b.highlight ? cats.indexOf(b.highlight) : -1;
  // Bars below a constant reference (e.g. 月目标) are drawn in the warning colour; with a highlight,
  // the other bars are toned down so the highlighted one still stands out.
  const below = belowRef(main.values, b.type === "bar" ? (refConst ?? ref?.values ?? null) : null);
  const barFill = (i: number) => (below[i] ? theme.warn : hl < 0 || i === hl ? theme.accent : theme.muted);
  const barOpacity = (i: number) => (below[i] && hl >= 0 && i !== hl ? 0.45 : 1);
  const unit = main.percent ? null : unitFromHeader(main.name);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ overflow: "visible", fontFamily: CSS_FONTS.sans }}>
      {unit && (
        <text class="chart-unit" x={0} y={14} font-size={16} fill={theme.mute}>
          {unit}
        </text>
      )}
      {axis.ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke={theme.line} stroke-width={1} />
          <text x={left - 12} y={y(t) + 6} text-anchor="end" font-size={18} fill={theme.mute}>
            {fmtValue(t, main.percent)}
          </text>
        </g>
      ))}
      {b.type === "bar" &&
        vals.map((v, i) => <rect key={i} x={cx(i) - bw / 2} y={Math.min(y(v), y(0))} width={bw} height={Math.abs(y(0) - y(v))} rx={6} fill={barFill(i)} opacity={barOpacity(i)} />)}
      {b.type === "line" && (
        <g>
          <polyline points={vals.map((v, i) => `${cx(i)},${y(v)}`).join(" ")} fill="none" stroke={theme.accent} stroke-width={4} stroke-linejoin="round" />
          {vals.map((v, i) => (
            <g key={i}>
              <circle cx={cx(i)} cy={y(v)} r={i === hl ? 9 : 6} fill={i === hl ? theme.accent : theme.bg} stroke={theme.accent} stroke-width={3} />
              <text x={cx(i)} y={y(v) - 16} text-anchor="middle" font-size={20} font-weight={700} fill={theme.ink}>
                {fmtValue(main.values[i], main.percent)}
              </text>
            </g>
          ))}
        </g>
      )}
      {segs.map(([a, z], k) => (
        <line key={`r${k}`} x1={a} x2={z} y1={y(refConst ?? 0)} y2={y(refConst ?? 0)} stroke={theme.ink} stroke-width={2} stroke-dasharray="8 7" opacity={0.6} />
      ))}
      {ref && refConst == null && (
        <polyline points={ref.values.map((v, i) => `${cx(i)},${y(v ?? 0)}`).join(" ")} fill="none" stroke={theme.ink} stroke-width={2} stroke-dasharray="8 7" opacity={0.6} />
      )}
      {b.type === "bar" &&
        vals.map((v, i) => (
          <text key={i} x={cx(i)} y={labelY(v)} text-anchor="middle" font-size={LABEL_PX} font-weight={700} fill={theme.ink} style={{ fontFamily: font }}>
            {fmtValue(main.values[i], main.percent)}
          </text>
        ))}
      {cats.map((c, i) => (
        <text key={i} x={cx(i)} y={H - bottom + 32} text-anchor="middle" font-size={19} fill={theme.mute}>
          {c}
        </text>
      ))}
    </svg>
  );
}

function PieSvg({ b, theme }: { b: Extract<Box, { kind: "chart" }>; theme: Theme }) {
  const { main } = chartSeries(b.data);
  const vals = main.values.map((v) => Math.max(0, v ?? 0));
  const total = vals.reduce((a, v) => a + v, 0) || 1;
  const R = Math.min(b.h, b.w * 0.5) / 2 - 10;
  const cx = R + 10;
  const cy = b.h / 2;
  let a0 = -Math.PI / 2;
  const arcs = vals.map((v, i) => {
    const a1 = a0 + (v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a: number, r: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    const d = `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, R * 0.56)} A${R * 0.56},${R * 0.56} 0 ${large} 0 ${p(a0, R * 0.56)} Z`;
    a0 = a1;
    return <path key={i} d={d} fill={theme.palette[i % theme.palette.length]} stroke={theme.bg} stroke-width={3} />;
  });
  return (
    <svg width={b.w} height={b.h} viewBox={`0 0 ${b.w} ${b.h}`} style={{ fontFamily: CSS_FONTS.sans }}>
      {arcs}
      {b.data.categories.map((c, i) => (
        <g key={i} transform={`translate(${cx * 2 + 40}, ${cy - (b.data.categories.length * 44) / 2 + i * 44})`}>
          <rect width={18} height={18} rx={4} fill={theme.palette[i % theme.palette.length]} />
          <text x={30} y={16} font-size={21} fill={theme.ink}>
            {c}　{Math.round((vals[i] / total) * 100)}%
          </text>
        </g>
      ))}
    </svg>
  );
}

// ── Table ───────────────────────────────────────────────────────────────────
function TableView({ b, theme, proof }: { b: Extract<Box, { kind: "table" }>; theme: Theme; proof: boolean }) {
  const numeric = b.data.headers.map((_, k) => k > 0 && b.data.series[k - 1]?.values.some((v) => v != null));
  const firstW = Math.round(b.w * (b.data.headers.length > 3 ? 0.28 : 0.34));
  const restW = (b.w - firstW) / Math.max(1, b.data.headers.length - 1);
  return (
    <table class={`bx bx-table t-${theme.id}`} style={{ ...pos(b), fontSize: `${b.fontSize}px`, color: theme.ink, fontFamily: CSS_FONTS.sans }}>
      <colgroup>
        <col style={{ width: `${firstW}px` }} />
        {b.data.headers.slice(1).map((_, k) => (
          <col key={k} style={{ width: `${restW}px` }} />
        ))}
      </colgroup>
      <thead>
        <tr style={{ height: `${b.rowH}px`, background: b.headFill }}>
          {b.data.headers.map((h, k) => (
            <th key={k} style={{ textAlign: numeric[k] ? "right" : "left", color: b.headInk, fontSize: `${Math.round(b.fontSize * 0.8)}px`, fontFamily: theme.id === "ink" ? CSS_FONTS.serif : undefined }}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {b.data.cells.map((row, r) => {
          const hl = b.highlight && b.data.categories[r] === b.highlight;
          return (
            <tr key={r} style={{ height: `${b.rowH}px`, fontWeight: hl ? 700 : 400, background: hl ? b.hlFill : undefined }}>
              {row.map((cell, k) => (
                <td key={k} style={{ textAlign: numeric[k] ? "right" : "left", borderBottom: `1px solid ${theme.line}`, color: hl ? theme.accent : undefined }}>
                  {proof && numeric[k] && cell ? (
                    <span class="num v" title={`${b.data.tableId} · ${b.data.headers[k]}`}>
                      {fmtCell(cell)}
                    </span>
                  ) : (
                    fmtCell(cell)
                  )}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
