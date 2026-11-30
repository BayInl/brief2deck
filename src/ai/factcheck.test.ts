import { describe, expect, it } from "vitest";
import { applyFix, factcheckDeck, factcheckPrompt, slideFields, validateIssues } from "./factcheck";
import { mockLlm } from "./llm";
import { sampleDeck, SAMPLE_MATERIAL } from "../deck/sample";
import { parseMaterial } from "../material/parse";
import { DEFAULT_BRIEF } from "../deck/types";

const m = parseMaterial(SAMPLE_MATERIAL);
const deck = sampleDeck(0);

describe("factcheck", () => {
  it("lists every text field with a path, including notes", () => {
    const f = slideFields(deck.slides[1]).map((x) => x.path);
    expect(f).toContain("title");
    expect(f).toContain("points.2.head");
    expect(f).toContain("notes");
  });

  it("keeps only issues whose quote exists, fixing wrong field names", () => {
    const issues = validateIssues(
      {
        issues: [
          { slide: "s2", field: "title", quote: "渠道库存偏高", problem: "x", fix: "渠道库存约 1.8 个月" }, // wrong field: it's in points.2.head
          { slide: "s2", field: "title", quote: "并不存在的话", problem: "x", fix: "y" },
          { slide: "s99", field: "title", quote: "不存在的页", problem: "x", fix: "y" },
        ],
      },
      deck,
    );
    expect(issues.length).toBe(1);
    expect(issues[0].path).toBe("points.2.head");
  });

  it("never auto-deletes a whole field or applies a missing fix", () => {
    const s2 = deck.slides[1];
    const title = slideFields(s2).find((f) => f.path === "title")!.text;
    const r = validateIssues({ issues: [
      { slide: 2, field: "title", quote: title, fix: "", problem: "x" },
      { slide: 2, field: "notes", quote: slideFields(s2).find((f) => f.path === "notes")!.text.slice(0, 6), problem: "x" },
    ] }, deck);
    expect(r.map((i) => i.fix)).toEqual([null, null]);
    expect(applyFix(s2, r[0])).toBeNull();
  });

  it("resolves page numbers and finds quotes reported on the wrong page", () => {
    const s2 = deck.slides[1];
    const title = slideFields(s2).find((f) => f.path === "title")!.text;
    const q = title.slice(0, 4);
    const forms = [2, "2", "第2页", "p2", "s2"].map((slide) => validateIssues({ issues: [{ slide, field: "title", quote: q, problem: "x", fix: "y" }] }, deck));
    for (const r of forms) expect(r.map((i) => [i.slideId, i.path])).toEqual([[s2.id, "title"]]);
    // Off-by-one page (the s0-cover case): the quote is only on page 2, the model said page 3.
    const off = validateIssues({ issues: [{ slide: 3, field: "title", quote: q, problem: "x", fix: "y" }] }, deck);
    expect(off.map((i) => i.slideId)).toEqual([s2.id]);
  });

  it("applies a fix immutably and refuses stale quotes", () => {
    const s = deck.slides[1];
    const fixed = applyFix(s, { path: "points.2.head", quote: "渠道库存偏高", fix: "渠道库存约 1.8 个月" });
    expect(fixed && fixed.layout === "bullets" && fixed.points[2].head).toContain("渠道库存约 1.8 个月");
    expect(s.layout === "bullets" && s.points[2].head).toContain("渠道库存偏高");
    expect(applyFix(s, { path: "title", quote: "没有这句", fix: "x" })).toBeNull();
  });

  it("runs end to end with a mock model", async () => {
    const llm = mockLlm(() => '```json\n{"issues":[{"slide":"s5","field":"notes","quote":"9 月放缓主要来自经销商库存","problem":"材料未说明放缓的主因","fix":"9 月放缓可能与经销商库存有关","severity":"medium"}]}\n```', { tokenDelayMs: 0 });
    const r = await factcheckDeck(llm, DEFAULT_BRIEF, m, deck);
    expect(r.issues.map((i) => [i.slideId, i.path, i.severity])).toEqual([["s5", "notes", "medium"]]);
  });

  it("prompt carries field paths and the material", () => {
    const p = factcheckPrompt(DEFAULT_BRIEF, m, deck);
    expect(p.user).toContain("2.points.0.head:");
    expect(p.user).toContain("[S1]");
  });
});
