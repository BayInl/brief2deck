// Slide themes. Colours are hex strings without alpha (PPTX-friendly).
// HTML uses CSS font stacks; PPTX uses fonts that ship with Office on Windows and macOS.
import type { ThemeId } from "../deck/types";

export type FontKind = "sans" | "serif" | "num";

export interface Theme {
  id: ThemeId;
  name: string;
  bg: string;
  ink: string;
  body: string;
  mute: string;
  line: string;
  accent: string;
  accent2: string;
  accent3: string;
  soft: string;
  /** Dark panel / dark slides. */
  dark: string;
  onDark: string;
  onDarkMute: string;
  /** Soft panel fill and faint decorative numeral colour. */
  band: string;
  numFaint: string;
  /** Muted bars in charts. */
  muted: string;
  /** Below-target bars and other warnings. */
  warn: string;
  /** Material-gap placeholders ([待补充]): text colour and soft fill. */
  gapInk: string;
  gapFill: string;
  /** Text on accent-coloured panels. */
  onAccent: string;
  onAccentMute: string;
  coverBg: string;
  coverInk: string;
  coverSub: string;
  /** Paper texture in HTML only (PPTX gets the flat bg). */
  texture: boolean;
  titleFont: FontKind;
  numFont: FontKind;
  palette: string[];
}

export const THEMES: Record<ThemeId, Theme> = {
  biz: {
    id: "biz",
    name: "商务蓝",
    bg: "#FFFFFF",
    ink: "#14233C",
    body: "#354155",
    mute: "#8A94A6",
    line: "#E3E8F0",
    accent: "#1F5FD1",
    accent2: "#7FA7EA",
    accent3: "#C9D8F4",
    soft: "#F2F6FC",
    dark: "#0F2547",
    onDark: "#FFFFFF",
    onDarkMute: "#8FB2F0",
    band: "#EEF3FC",
    numFaint: "#E3EBF8",
    muted: "#9DB9EE",
    warn: "#C2410C",
    gapInk: "#9A6A00",
    gapFill: "#FFF4D6",
    onAccent: "#FFFFFF",
    onAccentMute: "#CFE0FF",
    coverBg: "#0F2547",
    coverInk: "#FFFFFF",
    coverSub: "#C9D8F4",
    texture: false,
    titleFont: "sans",
    numFont: "sans",
    palette: ["#1F5FD1", "#7FA7EA", "#14233C", "#C9D8F4", "#8A94A6", "#4C7BD9"],
  },
  ink: {
    id: "ink",
    name: "墨韵",
    bg: "#F5EFE3",
    ink: "#1E1A15",
    body: "#3E372D",
    mute: "#958A77",
    line: "#D9CCB4",
    accent: "#B8402A",
    accent2: "#C99B55",
    accent3: "#8D9A9E",
    soft: "#ECE4D3",
    dark: "#1E1A15",
    onDark: "#F5EFE3",
    onDarkMute: "#C99B55",
    band: "#ECE4D3",
    numFaint: "#E8DEC8",
    muted: "#8D9A9E",
    warn: "#C2410C",
    gapInk: "#9A6A00",
    gapFill: "#FFF4D6",
    onAccent: "#FBEFE2",
    onAccentMute: "#F2CDBE",
    coverBg: "#F5EFE3",
    coverInk: "#1E1A15",
    coverSub: "#3E372D",
    texture: true,
    titleFont: "serif",
    numFont: "num",
    palette: ["#B8402A", "#C99B55", "#1E1A15", "#8D9A9E", "#958A77", "#D98A6F"],
  },
};

// Each stack starts with the exact font pptxFont() writes into the PPTX, so preview and export
// match wherever that font is installed (Windows / Office); later entries are the closest
// system fallbacks (macOS, Linux).
export const CSS_FONTS: Record<FontKind, string> = {
  sans: '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif',
  serif: '"SimSun", "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif',
  num: 'Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif',
};

/** PPTX font for a font kind. Themes pick numerals via theme.numFont (biz → sans, ink → num/Georgia). */
export function pptxFont(kind: FontKind, theme: Theme): string {
  if (kind === "serif") return "SimSun";
  if (kind === "num") return theme.id === "ink" ? "Georgia" : "Microsoft YaHei";
  return "Microsoft YaHei";
}
