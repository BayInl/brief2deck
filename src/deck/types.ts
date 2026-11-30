// Deck data model — the single source of truth shared by the LLM pipeline,
// the HTML renderer, the PPTX exporter and storage.
//
// Design rules (docs/product-plan.md §3, §7.4):
// - The LLM fills semantic slots only; it never emits HTML/CSS or coordinates.
// - Chart / table numbers are never copied by the model: they are resolved by
//   code from the user's pasted tables through a DataRef (column names).

export type ThemeId = "biz" | "ink";
export type LayoutId = "cover" | "bullets" | "stats" | "compare" | "table" | "chart";
export const LAYOUTS: readonly LayoutId[] = ["cover", "bullets", "chart", "stats", "compare", "table"] as const;

/** Reference into a pasted table, by column names (never by index). */
export interface DataRef {
  /** Table id, e.g. "T1". */
  table: string;
  /** Column used as category axis / first column, e.g. "月份". */
  category: string;
  /** Value columns, e.g. ["营收（万）"]. */
  values: string[];
  /** Optional subset of category values (row labels) to keep, in order. */
  rows?: string[];
}

interface SlideBase {
  id: string;
  layout: LayoutId;
  /** Point-of-view headline (观点句标题). */
  title: string;
  /** Speaker notes (讲稿备注). */
  notes?: string;
  /** Material slices this slide relies on, e.g. ["S3", "T1"]. */
  sources?: string[];
}

export interface CoverSlide extends SlideBase {
  layout: "cover";
  variant?: "cover" | "closing";
  kicker?: string;
  subtitle?: string;
  /** Closing only: 2–3 one-line conclusions to recap. */
  points?: string[];
  /** Closing only: 1–2 asks (需要的支持 / 待决策). */
  asks?: string[];
}

export interface BulletsSlide extends SlideBase {
  layout: "bullets";
  /** 2–4 points. */
  points: { head: string; body?: string }[];
  /** Visual variant: horizontal cards (default), numbered list beside a big claim, or a timeline (plans / next steps). */
  style?: "cards" | "list" | "timeline";
  /** Index of the point to emphasise with the accent fill; undefined = none. */
  emphasis?: number;
}

export interface StatItem {
  /** Display value, e.g. "1,286" or "42". "[待补充]" marks a material gap. */
  value: string;
  unit?: string;
  label: string;
  caption?: string;
}
export interface StatsSlide extends SlideBase {
  layout: "stats";
  /** 2–3 items. */
  stats: StatItem[];
}

export interface CompareSide {
  head: string;
  tag?: string;
  items: string[];
}
export interface CompareSlide extends SlideBase {
  layout: "compare";
  left: CompareSide;
  right: CompareSide;
}

export interface TableSlide extends SlideBase {
  layout: "table";
  data: DataRef;
  /** Category value of the row to emphasise. */
  highlight?: string;
}

export type ChartType = "bar" | "line" | "pie";
export interface ChartSlide extends SlideBase {
  layout: "chart";
  chart: {
    type: ChartType;
    /** values[0] is the plotted series. */
    data: DataRef;
    /** Optional value column drawn as a dashed reference line (e.g. 月目标). */
    line?: string;
    /** Category value to emphasise. */
    highlight?: string;
  };
  takeaway?: { label: string; value: string; text?: string };
}

export type Slide = CoverSlide | BulletsSlide | StatsSlide | CompareSlide | TableSlide | ChartSlide;

export interface DeckMeta {
  scene?: string;
  audience?: string;
  org?: string;
  date?: string;
}

export interface Deck {
  id: string;
  schema: 1;
  title: string;
  theme: ThemeId;
  createdAt: number;
  updatedAt: number;
  meta: DeckMeta;
  /** One-sentence core conclusion (核心结论). */
  thesis?: string;
  slides: Slide[];
}

// ---- Material (pasted by the user) ----

export interface Paragraph {
  id: string; // "S1"
  text: string;
}

export interface MaterialTable {
  id: string; // "T1"
  name: string;
  headers: string[];
  rows: string[][];
}

export interface Material {
  text: string;
  paragraphs: Paragraph[];
  tables: MaterialTable[];
  /** Rough token estimate of the raw text (for budget display). */
  tokens: number;
}

export const GAP_MARK = "[待补充]";

// ---- Storyline (故事线) and brief parameters ----

export interface OutlineItem {
  id: string;
  /** Point-of-view headline. */
  title: string;
  layout: LayoutId;
  /** What the page will contain (shown under the title in the storyline screen). */
  intent?: string;
  sources?: string[];
  section?: string;
  variant?: "cover" | "closing";
}

export interface MaterialGap {
  page?: number;
  text: string;
}

export interface Storyline {
  title: string;
  thesis: string;
  items: OutlineItem[];
  gaps: MaterialGap[];
}

export const SCENES = ["周报", "复盘", "述职", "提案", "课堂", "通用"] as const;
export type Scene = (typeof SCENES)[number];

export interface BriefParams {
  topic: string;
  scene: Scene;
  audience: string;
  pages: number;
  thesisHint: string;
  theme: ThemeId;
  org: string;
}

export const DEFAULT_BRIEF: BriefParams = { topic: "", scene: "周报", audience: "", pages: 8, thesisHint: "", theme: "biz", org: "" };
