import { describe, expect, it } from "vitest";
import { mockLlm, type LlmRequest } from "./llm";
import { mockResponder } from "./mock";
import { estimateDeck, estimateStoryline, generateDeck, generateStoryline, rewriteSlide, deckFrom } from "./pipeline";
import { normalizeSlide, normalizeStoryline, repairDataRef } from "./normalize";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL } from "../deck/sample";
import { DEFAULT_BRIEF, type BriefParams, type Slide } from "../deck/types";
import { storylinePrompt } from "./prompts";

const m = parseMaterial(SAMPLE_MATERIAL);
const p: BriefParams = { ...DEFAULT_BRIEF, scene: "复盘", topic: "华东区 Q3 销售复盘", pages: 8, audience: "销售 VP" };

describe("pipeline with mock LLM", () => {
  it("storyline → deck → rewrite end to end", async () => {
    const llm = mockLlm(mockResponder, { tokenDelayMs: 0, chunk: 37 });
    const { storyline } = await generateStoryline(llm, p, m);
    expect(storyline.items.length).toBe(9);
    expect(storyline.items[0].layout).toBe("cover");
    expect(storyline.items[8].variant).toBe("closing");
    expect(storyline.gaps.length).toBe(2);

    const seen: number[] = [];
    const { slides, filled } = await generateDeck(llm, p, m, storyline, { onSlide: (i) => seen.push(i) });
    expect(filled).toEqual([]);
    expect(seen.sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(slides[2].layout).toBe("chart");
    // offline demo exercises the 0.2.0 slots
    const cover = slides[0] as Extract<Slide, { layout: "cover" }>;
    expect(cover.kicker).toBe("复盘汇报");
    expect(cover.title).toBe(p.topic);
    const bullets = slides.filter((x): x is Extract<Slide, { layout: "bullets" }> => x.layout === "bullets");
    expect(bullets.map((b) => b.style)).toEqual(["list", "cards", "timeline"]);
    expect(bullets[0].emphasis).toBe(2);
    const closing = slides[8] as Extract<Slide, { layout: "cover" }>;
    expect(closing.variant).toBe("closing");
    expect(closing.points?.length).toBe(3);
    expect(closing.asks?.length).toBe(2);
    const chart = slides[2] as Extract<Slide, { layout: "chart" }>;
    expect(chart.takeaway?.text).toBe("三个月里唯一低于目标的月份");
    // human-visible text only: DataRefs (chart/table data) legitimately carry T1/T2, sources[] keeps S#/T#
    const visible = JSON.stringify(slides.map(({ sources, ...rest }) => ({ ...rest, data: undefined, chart: undefined })));
    expect(visible).not.toMatch(/[ST]\d|故事线|封面页|本页|结尾页|材料/);
    expect(slides[1].title).not.toMatch(/三个关键结论/);

    const deck = deckFrom(storyline, p, slides, "d1");
    const { slide } = await rewriteSlide(llm, p, m, deck, 1, "更简洁");
    expect(slide.title.startsWith("（改写）")).toBe(true);
    expect(slide.id).toBe(slides[1].id);
  });

  it("continues once after truncation and fills pages that never came", async () => {
    const calls: LlmRequest[] = [];
    const llm = {
      kind: "mock" as const,
      complete: async () => ({ text: "", model: "x", stopReason: "endTurn", cost: 0 }),
      stream: async (req: LlmRequest, onToken: (d: string) => void) => {
        calls.push(req);
        const text = req.purpose === "deck" ? '{"id":"s1","layout":"cover","title":"封面"}\n{"id":"s2","layout":"bullets","title":"第二页","points":[{"head":"a"}]}\n{"id":"s3","lay' : '{"id":"s3","layout":"bullets","title":"第三页","points":[{"head":"c"}]}';
        onToken(text);
        return { text, model: "x", stopReason: req.purpose === "deck" ? "maxTokens" : "endTurn", cost: 0.5 };
      },
    };
    const s = normalizeStoryline({ items: [{ title: "封面", layout: "cover" }, { title: "第二页", layout: "bullets" }, { title: "第三页", layout: "bullets" }, { title: "第四页", layout: "bullets", intent: "第四页内容" }] }, m, 4, "t");
    const r = await generateDeck(llm, p, m, s, { onSlide: () => {} });
    expect(calls.map((c) => c.purpose)).toEqual(["deck", "deck-continue"]);
    expect(r.cost).toBe(1);
    expect(r.slides.map((x) => x.title)).toEqual([p.topic, "第二页", "第三页", "第四页"]);
    expect(r.filled).toEqual(["s4"]);
  });

  it("gives a cost range before calling", () => {
    const [lo, hi] = estimateStoryline(p, m);
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeGreaterThan(lo);
    expect(hi).toBeLessThan(2);
    const s = normalizeStoryline({ items: Array.from({ length: 8 }, (_, i) => ({ title: `t${i}`, layout: i ? "bullets" : "cover" })) }, m, 8, "t");
    const [dlo, dhi] = estimateDeck(p, m, s);
    expect(dlo).toBeGreaterThan(0.3);
    expect(dhi).toBeLessThan(10);
  });
});

describe("normalize", () => {
  it("forbids charts when the material has no tables", () => {
    const noTables = parseMaterial("只有一段文字，没有表格。");
    const s = normalizeStoryline({ items: [{ title: "a", layout: "chart" }] }, noTables, 6, "t");
    expect(s.items.find((x) => x.title === "a")?.layout).toBe("bullets");
  });

  it("repairs column names and degrades unusable data refs", () => {
    expect(repairDataRef({ table: "T1", category: "月", values: ["营收(万)"] }, m)).toEqual({ table: "T1", category: "月份", values: ["营收（万）"] });
    const bad = normalizeSlide({ layout: "chart", title: "x", chart: { data: { table: "T9" } } }, undefined, parseMaterial("无表"), 0);
    expect(bad.layout).toBe("bullets");
  });

  it("keeps the target line column out of the plotted values", () => {
    const s = normalizeSlide({ layout: "chart", title: "t", chart: { type: "bar", data: { table: "T1", category: "月份", values: ["营收（万）", "月目标（万）"] }, line: "月目标（万）" } }, undefined, m, 0) as Extract<Slide, { layout: "chart" }>;
    expect(s.chart.data.values).toEqual(["营收（万）"]);
    expect(s.chart.line).toBe("月目标（万）");
  });

  it("drops unknown sources and clips long text", () => {
    const s = normalizeSlide({ layout: "bullets", title: "x".repeat(100), sources: ["S1", "S99", "t1"], points: [{ head: "a" }] }, undefined, m, 0);
    expect(s.sources).toEqual(["S1", "T1"]);
    expect(s.title.length).toBe(48);
  });

  it("prompts include numbered slices and table headers", () => {
    const pr = storylinePrompt(p, m);
    expect(pr.user).toContain("[S1]");
    expect(pr.user).toContain("列名：月份 | 营收（万） | 月目标（万）");
  });
});

describe("normalize · model quirks seen on staging", () => {
  it("strips role prefixes from titles", () => {
    const s = normalizeStoryline({ items: [{ title: "封面：华东区 Q3 销售复盘", layout: "cover" }, { title: "结语：巩固线上优势", layout: "closing" }] }, m, 6, "t");
    expect(s.items.map((x) => x.title)).toEqual(["华东区 Q3 销售复盘", "巩固线上优势"]);
  });
  it("accepts table refs written as {table, columns} or top-level fields", () => {
    const a = normalizeSlide({ layout: "table", title: "t", table: { table: "T2", category: "城市", columns: ["营收（万）"] } }, undefined, m, 0);
    expect(a.layout).toBe("table");
    const b = normalizeSlide({ layout: "table", title: "t", table: "T2", category: "城市", values: ["完成率"] }, undefined, m, 0);
    expect(b.layout === "table" && b.data.values).toEqual(["完成率"]);
  });
});

describe("normalize · test-2 findings", () => {
  const one = parseMaterial("明年计划：会员达到 18 万。\n\n季度表：\n季度\t会员（万）\nQ1\t9.1\nQ2\t10.2");
  it("downgrades a planned table that cites no table", () => {
    const s = normalizeStoryline({ items: [{ title: "封面", layout: "cover" }, { title: "明年冲刺 18 万", layout: "table", sources: ["S1"] }] }, one, 6, "t");
    expect(s.items[1].layout).toBe("bullets");
  });
  it("does not silently reuse the only table for an unrelated slide", () => {
    const item = { id: "s2", title: "明年冲刺 18 万", layout: "table" as const, sources: ["S1"] };
    expect(normalizeSlide({ layout: "table", title: "明年冲刺 18 万", points: [{ head: "会员 18 万" }] }, item, one, 1).layout).toBe("bullets");
  });
});
