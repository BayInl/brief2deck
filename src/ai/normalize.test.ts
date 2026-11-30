// 0.2.0 content polish: no invented numbers, no internal traces, layout variety, "总结与请求" closing.
import { describe, expect, it } from "vitest";
import { coverKicker, gapUnknownNumbers, materialHasNumbers, normalizeSlide, normalizeStoryline, scrubNotes, scrubTrace, type SlideContext } from "./normalize";
import { deckPrompt, storylinePrompt } from "./prompts";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL } from "../deck/sample";
import { DEFAULT_BRIEF, GAP_MARK, type BriefParams, type OutlineItem, type Slide, type Storyline } from "../deck/types";

type Of<L extends Slide["layout"]> = Extract<Slide, { layout: L }>;
const m = parseMaterial(SAMPLE_MATERIAL);
const topicOnly = parseMaterial("");
const qualitative = parseMaterial("团队希望改进新人入职流程，目前反馈是资料分散、导师投入不稳定。");
const p: BriefParams = { ...DEFAULT_BRIEF, scene: "复盘", topic: "华东区 Q3 销售复盘", pages: 8 };

describe("1a · prompts for material without numbers", () => {
  it("detects number-free material", () => {
    expect(materialHasNumbers(m)).toBe(true);
    expect(materialHasNumbers(topicOnly)).toBe(false);
    expect(materialHasNumbers(qualitative)).toBe(false);
    expect(materialHasNumbers(parseMaterial("2026 年计划在 3 月上线"))).toBe(false); // years / months are not data
  });
  it("forbids stats and specific numbers, allows suggestions", () => {
    const sp = storylinePrompt({ ...p, topic: "新人入职流程优化" }, qualitative).system;
    expect(sp).toContain('禁止使用 "stats"');
    expect(sp).toContain("无数字材料规则");
    const s: Storyline = { title: "t", thesis: "", items: [{ id: "s1", title: "t", layout: "cover" }], gaps: [] };
    const dp = deckPrompt(p, topicOnly, s).system;
    expect(dp).toContain("不得出现具体数字");
    expect(dp).toContain("建议");
    // with numbers: stats allowed, no-number rule absent
    expect(storylinePrompt(p, m).system).not.toContain("无数字材料规则");
    expect(storylinePrompt(p, m).system).toContain('"stats"：2–3 个材料里的关键数字');
  });
  it("asks for 总结与请求 closings and 需要的支持 in scene hints", () => {
    for (const scene of ["复盘", "述职", "周报", "提案"] as const) expect(storylinePrompt({ ...p, scene }, m).system).toContain("需要的支持");
    const s: Storyline = { title: "t", thesis: "", items: [{ id: "s1", title: "t", layout: "cover" }], gaps: [] };
    const dp = deckPrompt(p, m, s).system;
    expect(dp).toMatch(/"variant":"closing","title":"总结与请求","points":\[/);
    expect(dp).toContain('"asks":[');
    expect(dp).toContain("禁止写材料编号");
    expect(dp).toContain("不描述页面");
    expect(dp).not.toMatch(/"text":"单位/);
  });
});

describe("1b · numbers in storyline titles must come from the material", () => {
  it("replaces untraceable numbers with the gap mark, keeps material numbers, years and counts", () => {
    const s = normalizeStoryline(
      {
        items: [
          { title: "华东区 Q3 销售复盘", layout: "cover" },
          { title: "营收 3,450 万，同比增长 18%", layout: "bullets", sources: ["S1"] },
          { title: "转化率提升 35%，获客成本下降 20%", layout: "bullets" },
          { title: "2026 年三个重点：渠道、新客、南京", layout: "bullets" },
          { title: "9 月环比下降 7.7%", layout: "bullets", sources: ["T1"] },
        ],
      },
      m,
      8,
      "t",
    );
    expect(s.items[1].title).toBe("营收 3,450 万，同比增长 18%");
    expect(s.items[2].title).toBe(`转化率提升 ${GAP_MARK}，获客成本下降 ${GAP_MARK}`);
    expect(s.items[3].title).toBe("2026 年三个重点：渠道、新客、南京");
    expect(s.items[4].title).toBe("9 月环比下降 7.7%"); // derived: (1080−1170) ÷ 1170
  });
  it("topic-only material: every number in a title is a gap, stats pages become bullets", () => {
    const s = normalizeStoryline({ items: [{ title: "入职流程优化", layout: "cover" }, { title: "新人留存率提升 30%", layout: "stats" }, { title: "两周内完成导师匹配", layout: "bullets" }] }, topicOnly, 6, "t");
    expect(s.items[1].title).toBe(`新人留存率提升 ${GAP_MARK}`);
    expect(s.items[1].layout).toBe("bullets");
    expect(gapUnknownNumbers("2025 年 3 件事", topicOnly)).toBe("2025 年 3 件事");
  });
  it("the cover title is the brief topic", () => {
    const s = normalizeStoryline({ title: "模型起的标题", items: [{ title: "模型封面", layout: "cover" }, { title: "a", layout: "bullets" }] }, m, 6, "t", { topic: "华东区 Q3 销售复盘" });
    expect(s.items[0].title).toBe("华东区 Q3 销售复盘");
    expect(s.title).toBe("华东区 Q3 销售复盘");
  });
});

describe("1c · stats pages with missing values", () => {
  it("degrades to a list of what needs filling in, keeping the title", () => {
    const s = normalizeSlide(
      { layout: "stats", title: "新客成为增长主力", stats: [{ value: "[待补充]", label: "老客续约率", unit: "%" }, { value: "", label: "客单价" }, { value: "1,286", label: "新签客户", unit: "家" }] },
      undefined,
      m,
      3,
    ) as Of<"bullets">;
    expect(s.layout).toBe("bullets");
    expect(s.style).toBe("list");
    expect(s.title).toBe("新客成为增长主力");
    expect(s.points.map((x) => x.head)).toEqual(["老客续约率", "客单价", "新签客户"]);
    expect(s.points[0].body).toBe("需要补齐：老客续约率（%）");
    expect(s.points[1].body).toBe("需要补齐：客单价");
    expect(s.points[2].body).toContain("1,286");
  });
  it("keeps a stats page with a single gap", () => {
    const s = normalizeSlide({ layout: "stats", title: "t", stats: [{ value: "42", unit: "%", label: "新客占比" }, { value: "[待补充]", label: "续约率" }] }, undefined, m, 3);
    expect(s.layout).toBe("stats");
  });
  it("number-free material: model-written stat values count as gaps", () => {
    const s = normalizeSlide({ layout: "stats", title: "t", stats: [{ value: "30", unit: "%", label: "留存率" }, { value: "5", label: "导师人数" }] }, undefined, qualitative, 2);
    expect(s.layout).toBe("bullets");
    expect((s as Of<"bullets">).points.every((x) => x.body?.startsWith("需要补齐："))).toBe(true);
  });
});

describe("2 · no internal traces on slides", () => {
  it("strips material refs and 故事线 mentions", () => {
    expect(scrubTrace("新客营收 1,450 万（来自 S3、T1）")).toBe("新客营收 1,450 万");
    expect(scrubTrace("去年同期 2,924 万，出处 S2")).toBe("去年同期 2,924 万");
    expect(scrubTrace("S3：线上直营同比 +31%")).toBe("线上直营同比 +31%");
    expect(scrubTrace("线上直营 [S4] 增长最快")).toBe("线上直营 增长最快");
    expect(scrubTrace("按故事线，这一部分讲渠道。9 月放缓来自经销商")).toBe("这一部分讲渠道。9 月放缓来自经销商");
    expect(scrubTrace("Q3 营收 3,450 万")).toBe("Q3 营收 3,450 万");
  });
  it("cleans notes openers", () => {
    expect(scrubNotes("封面页，我先说结论：Q3 整体达标。")).toBe("我先说结论：Q3 整体达标。");
    expect(scrubNotes("本页展示三个结论，据 S1 营收达标。")).toBe("三个结论，营收达标。");
    expect(scrubNotes("结尾页：感谢大家。")).toBe("感谢大家。");
  });
  it("scrubs every text slot but keeps sources[]", () => {
    const st = normalizeSlide(
      { layout: "stats", title: "新客成为增长主力（见 S3）", notes: "本页讲新客。据 S3，新客贡献四成。", sources: ["S3", "S1"], stats: [{ value: "42", unit: "%", label: "新客占比", caption: "来源：S3" }, { value: "1,286", label: "新签客户", caption: "上海、杭州合计占 61%（S3）" }] },
      undefined,
      m,
      3,
    ) as Of<"stats">;
    expect(st.title).toBe("新客成为增长主力");
    expect(st.stats[0].caption).toBeUndefined();
    expect(st.stats[1].caption).toBe("上海、杭州合计占 61%");
    expect(st.notes).not.toMatch(/S3|本页/);
    expect(st.sources).toEqual(["S3", "S1"]);
    const b = normalizeSlide({ layout: "bullets", title: "t", points: [{ head: "S5：库存偏高", body: "9 月库存约 1.8 个月（来自 S5）" }, { head: "南京延期", body: "据故事线第 6 页" }] }, undefined, m, 1) as Of<"bullets">;
    expect(JSON.stringify(b.points)).not.toMatch(/S5|故事线/);
  });
  it("chart takeaway drops 单位 / 出处 clauses", () => {
    const c = normalizeSlide(
      { layout: "chart", title: "t", chart: { type: "bar", data: { table: "T1", category: "月份", values: ["营收（万）"] } }, takeaway: { label: "9 月 vs 目标", value: "−6.1%", text: "单位：万元，三个月里唯一低于目标的月份。数据来自月度营收表" } },
      undefined,
      m,
      2,
    ) as Of<"chart">;
    expect(c.takeaway?.text).toBe("三个月里唯一低于目标的月份。");
  });
  it("cover: code-generated kicker, topic as title, model line moves to subtitle", () => {
    expect(coverKicker({ scene: "复盘", org: "销售运营部" })).toBe("复盘汇报 · 销售运营部");
    expect(coverKicker({ scene: "述职" })).toBe("述职汇报");
    const ctx: SlideContext = { params: { topic: "华东区 Q3 销售复盘", scene: "复盘", org: "销售运营部" } };
    const c = normalizeSlide({ layout: "cover", title: "Q3 整体达标，9 月放缓", kicker: "Q3 REVIEW" }, { id: "s1", title: "x", layout: "cover" }, m, 0, ctx) as Of<"cover">;
    expect(c.title).toBe("华东区 Q3 销售复盘");
    expect(c.kicker).toBe("复盘汇报 · 销售运营部");
    expect(c.subtitle).toBe("Q3 整体达标，9 月放缓");
    const keep = normalizeSlide({ layout: "cover", title: "x", subtitle: "模型写的副标题" }, { id: "s1", title: "x", layout: "cover" }, m, 0, ctx) as Of<"cover">;
    expect(keep.subtitle).toBe("模型写的副标题");
  });
});

describe("3 · layout variety", () => {
  const outline = (layouts: [string, string][]): Storyline =>
    normalizeStoryline({ items: layouts.map(([title, layout]) => ({ title, layout, sources: ["S1", "S3", "S4", "S5"] })) }, m, 10, "t");

  it("storyline: a comparison-like bullets page becomes compare when bullets pile up", () => {
    const s = outline([
      ["封面", "cover"],
      ["Q3 整体达标", "bullets"],
      ["新客成为主力", "bullets"],
      ["线上 vs 经销商：一升一降", "bullets"],
      ["总结与请求", "closing"],
    ]);
    expect(s.items[3].layout).toBe("compare");
    expect(s.items[1].layout).toBe("bullets");
  });
  it("never invents chart/table pages", () => {
    const s = outline([["封面", "cover"], ["a", "bullets"], ["b", "bullets"], ["c", "bullets"], ["d", "bullets"]]);
    expect(s.items.some((x) => x.layout === "chart" || x.layout === "table")).toBe(false);
  });

  const items: OutlineItem[] = [
    { id: "s1", title: "封面", layout: "cover" },
    { id: "s2", title: "Q3 整体达标", layout: "bullets" },
    { id: "s3", title: "新客成为主力", layout: "bullets" },
    { id: "s4", title: "渠道表现分化", layout: "bullets" },
    { id: "s5", title: "Q4 下一步计划", layout: "bullets" },
  ];
  const story: Storyline = { title: "t", thesis: "Q3 达成年度目标 76%；9 月放缓", items, gaps: [] };

  it("bullets whose heads carry material numbers become stats when there are too many bullets pages", () => {
    const slides: (Slide | undefined)[] = [];
    const s = normalizeSlide({ layout: "bullets", title: "新客成为主力", points: [{ head: "新签客户 1,286 家", body: "上海、杭州合计占 61%" }, { head: "新客营收 1,450 万" }] }, items[2], m, 2, { storyline: story, slides }) as Of<"stats">;
    expect(s.layout).toBe("stats");
    expect(s.stats.map((x) => x.value)).toEqual(["1,286", "1,450"]);
    expect(s.stats[0].unit).toBe("家");
    expect(s.stats[1].unit).toBe("万");
    expect(s.stats[0].label).toBe("新签客户");
  });
  it("does not convert invented numbers, and not in a rewrite", () => {
    const pts = [{ head: "新签客户 999 家" }, { head: "新客营收 1,450 万" }];
    expect(normalizeSlide({ layout: "bullets", title: "t", points: pts }, items[2], m, 2, { storyline: story, slides: [] }).layout).toBe("bullets");
    const ok = [{ head: "新签客户 1,286 家" }, { head: "新客营收 1,450 万" }];
    expect(normalizeSlide({ layout: "bullets", title: "t", points: ok }, items[2], m, 2, { storyline: story, slides: [], rewrite: true }).layout).toBe("bullets");
  });
  it("styles: timeline for plans, cards/list alternate, valid model style respected", () => {
    const slides: (Slide | undefined)[] = new Array(items.length).fill(undefined);
    const ctx: SlideContext = { storyline: story, slides };
    const run = (k: number, o: Record<string, unknown>) => (slides[k] = normalizeSlide({ layout: "bullets", title: items[k].title, points: [{ head: "a" }, { head: "b" }], ...o }, items[k], m, k, ctx)) as Of<"bullets">;
    expect(run(1, {}).style).toBe("cards");
    expect(run(2, {}).style).toBe("list");
    expect(run(3, { style: "list" }).style).toBe("cards"); // same as the previous bullets page → alternate
    expect(run(4, {}).style).toBe("timeline");
    expect(run(3, { style: "timeline" }).style).toBe("timeline");
  });
  it("emphasis: in-range integer only; 2-point bullets are not padded", () => {
    const one = (emphasis: unknown) => (normalizeSlide({ layout: "bullets", title: "t", points: [{ head: "a" }, { head: "b" }], emphasis }, undefined, m, 1) as Of<"bullets">);
    expect(one(1).emphasis).toBe(1);
    expect(one("0").emphasis).toBe(0);
    expect(one(2).emphasis).toBeUndefined();
    expect(one(-1).emphasis).toBeUndefined();
    expect(one(0.5).emphasis).toBeUndefined();
    expect(one(undefined).emphasis).toBeUndefined();
    expect(one(1).points).toHaveLength(2);
  });
});

describe("4 · closing = 总结与请求", () => {
  const story: Storyline = {
    title: "t",
    thesis: "Q3 达成年度目标 76%，但 9 月放缓；Q4 先压库存",
    items: [
      { id: "s1", title: "华东区 Q3 销售复盘", layout: "cover" },
      { id: "s2", title: "Q3 整体达标，但 9 月出现放缓信号", layout: "bullets" },
      { id: "s3", title: `老客续约率 ${GAP_MARK}`, layout: "stats" },
      { id: "s4", title: "Q4 先压库存、补齐南京缺口", layout: "bullets" },
      { id: "s5", title: "总结与请求", layout: "cover", variant: "closing" },
    ],
    gaps: [],
  };
  const closingItem = story.items[4];

  it("keeps model points and asks, trims asks to 2 × 40 chars", () => {
    const c = normalizeSlide(
      { layout: "cover", variant: "closing", title: "总结与请求", points: ["结论一", "结论二（来自 S1）", "结论三", "结论四"], asks: ["确认负责人", "批准补招 2 人", "第三个请求", "x"].map((a, i) => (i === 0 ? a + "和截止时间".repeat(10) : a)) },
      closingItem,
      m,
      4,
      { storyline: story },
    ) as Of<"cover">;
    expect(c.variant).toBe("closing");
    expect(c.points).toEqual(["结论一", "结论二", "结论三"]);
    expect(c.asks).toHaveLength(2);
    expect(c.asks![0].length).toBeLessThanOrEqual(40);
  });
  it("falls back to thesis + key titles, and replaces a bare thank-you title", () => {
    const c = normalizeSlide({ layout: "cover", title: "谢谢", subtitle: "Q&A" }, closingItem, m, 4, { storyline: story }) as Of<"cover">;
    expect(c.title).toBe("总结与请求");
    expect(c.points).toEqual(["Q3 达成年度目标 76%，但 9 月放缓", "Q3 整体达标，但 9 月出现放缓信号", "Q4 先压库存、补齐南京缺口"]);
    expect(c.points!.join("")).not.toContain(GAP_MARK);
    expect(c.asks).toBeUndefined();
    expect(c.kicker).toBeUndefined();
  });
});
