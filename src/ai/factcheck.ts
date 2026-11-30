// AI fact check (核验): one extra call that reviews every slide's wording against the material.
// Numbers are already verified by code (deck/verify.ts); this pass catches what rules cannot:
// contradictions ("线下" vs "线上"), unsupported qualitative claims, wrong judgements in titles.
// Every issue must quote the slide text verbatim — issues whose quote is not found are dropped.
import type { BriefParams, Deck, Material, Slide } from "../deck/types";
import { estimateTokens } from "../material/numbers";
import type { LlmAdapter } from "./llm";
import { estimateRange } from "./models";
import { materialBlock } from "./prompts";
import { firstObject } from "./scan";

export interface FactIssue {
  id: string; // stable key
  slideId: string;
  path: string; // e.g. "title", "points.1.head", "notes"
  quote: string;
  problem: string;
  /** Replacement for `quote`; "" deletes it; null = no safe automatic fix (edit by hand). */
  fix: string | null;
  severity: "high" | "medium";
}

/** Every editable text field of a slide, addressed by a path. */
export function slideFields(s: Slide): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [{ path: "title", text: s.title }];
  const push = (path: string, text?: string) => text && out.push({ path, text });
  switch (s.layout) {
    case "cover":
      push("subtitle", s.subtitle);
      break;
    case "bullets":
      s.points.forEach((p, i) => (push(`points.${i}.head`, p.head), push(`points.${i}.body`, p.body)));
      break;
    case "stats":
      s.stats.forEach((x, i) => (push(`stats.${i}.label`, x.label), push(`stats.${i}.caption`, x.caption)));
      break;
    case "compare":
      for (const side of ["left", "right"] as const) {
        push(`${side}.head`, s[side].head);
        s[side].items.forEach((it, i) => push(`${side}.items.${i}`, it));
      }
      break;
    case "chart":
      if (s.takeaway) (push("takeaway.label", s.takeaway.label), push("takeaway.text", s.takeaway.text));
      break;
    case "table":
      break;
  }
  push("notes", s.notes);
  return out;
}

function getAt(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o == null ? o : (o as Record<string, unknown>)[k]), obj);
}

/** Replace `quote` with `fix` inside the field at `path` (immutable). Returns null if the quote is gone. */
export function applyFix(s: Slide, issue: Pick<FactIssue, "path" | "quote" | "fix">): Slide | null {
  if (issue.fix === null) return null;
  const cur = getAt(s, issue.path);
  if (typeof cur !== "string" || !cur.includes(issue.quote)) return null;
  const next = structuredClone(s) as unknown as Record<string, unknown>;
  const keys = issue.path.split(".");
  let o: Record<string, unknown> = next;
  for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[keys[keys.length - 1]] = cur.replace(issue.quote, () => issue.fix as string);
  return next as unknown as Slide;
}

export function factcheckPrompt(p: BriefParams, m: Material, deck: Deck): { system: string; user: string } {
  const system = `你是严格的事实核查编辑。逐条检查幻灯片文字是否与用户材料一致。

只报告确有问题的地方：
1. 与材料矛盾的说法（例如把"线上"写成"线下"；说"前三季度都未达标"但其中有季度达标）
2. 材料中没有依据的事实、原因或评价（编造的定性描述，例如材料没提到却写"ROI承压"）
3. 数字或计算错误（与材料不符，或推算算错）

不要报告：措辞风格、可以从材料直接推出的结论、"[待补充]" 占位、合理的概括。
${m.paragraphs.length || m.tables.length ? "" : "用户没有提供材料：只报告明显的事实错误或具体到数字的断言。"}
每条问题给出最小改动的修改建议：quote 是需要替换的原文片段（必须与原文一字不差，尽量短），fix 是替换后的片段（只有删掉一个多余分句时才写空字符串；标题不能删除，要给出改写后的说法）。
problem 用一句话说明依据，不超过 40 字。先在心里核对完，再输出结论。

只输出一个 JSON 对象，不要 Markdown，JSON 之后不要再写任何文字：
{"issues":[{"slide":3,"field":"title","quote":"前三季度存在缺口","fix":"Q2、Q3 存在缺口","problem":"Q1 实际 9.1 万高于目标 9.0 万","severity":"high"}]}
没有问题时输出 {"issues":[]}。`;
  // Pages are keyed by their 1-based number: ids like "s0" made the model report off-by-one pages.
  const truncated = m.tables.some((t) => t.rows.length > FC_ROWS);
  const lines = deck.slides.flatMap((s, k) => slideFields(s).map((f) => `${k + 1}.${f.path}: ${f.text}`));
  const user = `主题：${deck.title}${p.scene ? `（${p.scene}）` : ""}\n\n幻灯片文字（页码.字段: 内容；slide 填页码数字）：\n${lines.join("\n")}\n\n材料：\n${materialBlock(m, FC_ROWS)}`;
  return { system: truncated ? system + `\n材料里的长表格只显示了前 ${FC_ROWS} 行：涉及未显示行的说法无法核对，不要报告。` : system, user };
}

const FC_ROWS = 80;
export const FACTCHECK_MAX = 1500;

export function estimateFactcheck(p: BriefParams, m: Material, deck: Deck): [number, number] {
  const pr = factcheckPrompt(p, m, deck);
  return estimateRange(estimateTokens(pr.system) + estimateTokens(pr.user), FACTCHECK_MAX, 250);
}

/** Before the deck exists we only know the storyline size: approximate from page count. */
export function estimateFactcheckForPages(m: Material, pages: number): [number, number] {
  const input = estimateTokens(materialBlock(m)) + 500 + pages * 160;
  return estimateRange(input, FACTCHECK_MAX, 250);
}

/** Keep only issues whose quote really exists in the referenced field; de-duplicate. */
export function validateIssues(raw: unknown, deck: Deck): FactIssue[] {
  const list = Array.isArray((raw as { issues?: unknown })?.issues) ? ((raw as { issues: unknown[] }).issues as Record<string, unknown>[]) : [];
  const out: FactIssue[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    const quote = String(r.quote ?? "").trim();
    if (!quote) continue;
    // "slide" is a page number (3, "3", "第3页", "p3"); older outputs may use the slide id.
    const raw = String(r.slide ?? r.page ?? r.id ?? "").trim();
    const num = /^(?:第|p|P)?\s*(\d+)\s*页?$/.exec(raw);
    const named = deck.slides.find((s) => s.id === raw) ?? (num ? deck.slides[Number(num[1]) - 1] : undefined);
    // The model may get the page or the field slightly wrong: prefer the named page, then any page with the quote.
    const order = named ? [named, ...deck.slides.filter((s) => s !== named)] : deck.slides;
    let slide: Slide | undefined;
    let field: { path: string; text: string } | undefined;
    for (const s of order) {
      const fields = slideFields(s);
      field = fields.find((f) => f.path === String(r.field ?? "") && f.text.includes(quote)) ?? fields.find((f) => f.text.includes(quote));
      if (field) { slide = s; break; }
    }
    if (!slide || !field) continue;
    const slideId = slide.id;
    const key = `${slideId}|${field.path}|${quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: key,
      slideId,
      path: field.path,
      quote,
      problem: String(r.problem ?? r.reason ?? "").slice(0, 120) || "与材料不一致",
      fix: safeFix(r.fix ?? r.suggestion, quote, field.text),
      severity: r.severity === "medium" ? "medium" : "high",
    });
  }
  return out.slice(0, 20);
}

/** A fix we can apply blindly: a string that doesn't wipe out the whole field. */
function safeFix(fix: unknown, quote: string, text: string): string | null {
  if (typeof fix !== "string") return null;
  const f = fix.trim();
  if (f === quote) return null;
  if (!f && text.trim() === quote) return null;
  return f;
}

export async function factcheckDeck(llm: LlmAdapter, p: BriefParams, m: Material, deck: Deck, signal?: AbortSignal): Promise<{ issues: FactIssue[]; cost: number; model: string }> {
  const r = await llm.complete({ ...factcheckPrompt(p, m, deck), maxTokens: FACTCHECK_MAX, purpose: "factcheck", signal });
  return { issues: validateIssues(firstObject(r.text), deck), cost: r.cost, model: r.model };
}
