// Positioned primitives on a 1280×720 canvas (96 px per inch → 13.333×7.5 in).
// Produced once by layout.ts + fit.ts, consumed by both SlideView (HTML) and pptx.ts.
import type { ChartType } from "../deck/types";
import type { ResolvedData } from "../deck/dataref";
import type { FontKind } from "./theme";

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextStyle {
  font: FontKind;
  size: number;
  weight?: 400 | 500 | 600 | 700 | 800;
  color: string;
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
  lineHeight?: number;
  /** px */
  letterSpacing?: number;
  vertical?: boolean;
  /** Single-line content (big numbers, tags, page numbers): never wraps; fit by width. */
  nowrap?: boolean;
  /** px gap after each paragraph */
  paraGap?: number;
}

export interface Run {
  text: string;
  /** Relative to the box font size. */
  scale?: number;
  color?: string;
  weight?: TextStyle["weight"];
  font?: FontKind;
  /** Material-gap placeholder: rendered as an amber fill-in chip (preview) / highlighted run (PPTX). */
  gap?: boolean;
}

export interface Para {
  runs: Run[];
  bullet?: boolean;
}

export type Box =
  | (Rect & { kind: "rect"; role?: string; fill?: string; line?: { color: string; width: number; dash?: boolean }; radius?: number; rotate?: number; ellipse?: boolean; texture?: boolean })
  | (Rect & { kind: "text"; role: string; paras: Para[]; style: TextStyle; fit?: [number, number]; rotate?: number; overflow?: boolean })
  | (Rect & { kind: "chart"; role: "chart"; type: ChartType; data: ResolvedData; line?: string; highlight?: string })
  | (Rect & { kind: "table"; role: "table"; data: ResolvedData; highlight?: string; fontSize: number; rowH: number; headFill: string; headInk: string; hlFill: string })
  | (Rect & { kind: "missing"; role: "missing"; message: string });

export type TextBox = Extract<Box, { kind: "text" }>;

export const para = (text: string, extra?: Partial<Para>): Para => ({ runs: [{ text }], ...extra });
export const paraText = (p: Para) => p.runs.map((r) => r.text).join("");
