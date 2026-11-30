// Offline responder for development and standalone preview (0 CU).
// Produces responses in exactly the format the real prompts ask for.
// The demo deck exercises every bullets style (list / cards / timeline), an emphasis index,
// a "总结与请求" closing page with points + asks, clean captions and first-person notes.
import type { LlmRequest } from "./llm";
import { sampleDeck } from "../deck/sample";
import type { Slide } from "../deck/types";

/** The offline demo deck, as the model would write it (no kicker: the code generates it). */
export function mockSlides(): Slide[] {
  const base = sampleDeck(0).slides;
  const by = (id: string) => base.find((s) => s.id === id)!;
  const cover = by("s1");
  const slides: Slide[] = [
    { ...cover, layout: "cover", kicker: undefined, notes: "我先说结论：Q3 整体达标，但 9 月出现了放缓信号。今天重点讲原因和 Q4 要做的两件事。" } as Slide,
    {
      ...(by("s2") as Extract<Slide, { layout: "bullets" }>),
      title: "Q3 整体达标，但 9 月出现放缓信号",
      style: "list",
      emphasis: 2,
      notes: "我先讲三个结论：整体达标，新客是主力，但 9 月出现了回落，这是今天想重点讨论的。",
    },
    {
      ...(by("s3") as Extract<Slide, { layout: "chart" }>),
      takeaway: { label: "9 月 vs 目标", value: "−6.1%", text: "单位：万元，三个月里唯一低于目标的月份" },
      notes: "三个月都在一千万以上，但一个月比一个月低，到 9 月已经比目标少了约 6%。原因我放在渠道那一页展开。",
    },
    (() => {
      const s4 = by("s4") as Extract<Slide, { layout: "stats" }>;
      return {
        ...s4,
        stats: s4.stats.map((x) => (x.value === "[待补充]" ? { ...x, caption: "汇报前补齐" } : x)),
        notes: "新客贡献了四成营收。老客续约率目前还缺数据，我会在汇报前补上。",
      };
    })(),
    { ...by("s5"), notes: "同一个季度，两个渠道走势相反：线上在涨，经销商在降。9 月放缓主要来自经销商库存。" },
    { ...by("s6"), notes: "上海超额完成；南京完成率 81%，是重点城市里最低的，主要是两家大客户延期。" },
    {
      id: "s7",
      layout: "bullets",
      style: "cards",
      title: "两个短板：经销商库存偏高，南京大客户延期",
      points: [
        { head: "经销商库存偏高", body: "9 月渠道库存约 1.8 个月，促销返利占营收 6.5%" },
        { head: "南京大客户延期", body: "南京完成率 81%，为重点城市最低" },
      ],
      sources: ["S5", "S6"],
      notes: "我把问题归成两个短板：一是经销商库存偏高，二是南京两家大客户延期。下一页讲对应的动作。",
    },
    {
      ...(by("s7") as Extract<Slide, { layout: "bullets" }>),
      id: "s8",
      style: "timeline",
      notes: "Q4 我们只做两件事：把经销商库存降到 1.2 个月以内，南京补招两名大客户经理。负责人和截止时间还需要会上确认。",
    },
    {
      id: "s9",
      layout: "cover",
      variant: "closing",
      title: "总结与请求",
      points: ["Q3 达成年度目标 76%，9 月出现放缓", "线上增长快，经销商渠道压库存", "Q4 先压库存、补齐南京缺口"],
      asks: ["确认库存压降的负责人和截止时间", "批准南京补招 2 名大客户经理"],
      sources: ["S1", "S7"],
      notes: "最后我总结三点，也想请大家支持两件事：明确库存压降的负责人和时间，批准南京补招两个人。",
    },
  ];
  return slides;
}

const INTENT: Partial<Record<Slide["layout"], string>> = { chart: "柱状图 · 月度营收 vs 月目标", table: "表格 · 四城营收与完成率", stats: "三张数据卡", compare: "左右对比 · 线上 vs 经销商" };

export function mockResponder(req: LlmRequest): string {
  const deck = sampleDeck(0);
  const slides = mockSlides();
  if (req.purpose === "storyline") {
    const items = slides.map((s) => ({
      title: s.title,
      layout: s.layout === "cover" && s.variant === "closing" ? "closing" : s.layout,
      intent: s.layout === "cover" && s.variant === "closing" ? "回顾结论，提出需要的支持" : INTENT[s.layout],
      sources: s.sources ?? [],
    }));
    // simulate typical model noise: prose + fence
    return "好的，以下是故事线：\n```json\n" + JSON.stringify({ title: deck.title, thesis: deck.thesis, items, gaps: [{ page: 4, text: "缺少老客续约率" }, { page: 8, text: "Q4 行动缺少负责人和截止时间" }] }, null, 2) + "\n```";
  }
  if (req.purpose === "deck" || req.purpose === "deck-continue") {
    const ids = [...req.user.matchAll(/^(s\d+) \|/gm)].map((m) => m[1]);
    return slides
      .filter((s) => ids.includes(s.id))
      .map((s) => JSON.stringify(s))
      .join("\n");
  }
  if (req.purpose === "rewrite") {
    const m = /当前这一页：\n(.+)\n\n修改要求/s.exec(req.user);
    const cur = m ? JSON.parse(m[1]) : { id: "s1", layout: "bullets", title: "示例" };
    return JSON.stringify({ ...cur, title: String(cur.title).replace(/^(（改写）)?/, "（改写）") });
  }
  if (req.purpose === "factcheck") {
    return JSON.stringify({ issues: [{ slide: 5, field: "notes", quote: "9 月放缓主要来自经销商库存", problem: "材料没有说明 9 月放缓的主要原因，这是推断", fix: "9 月放缓可能与经销商库存偏高有关", severity: "medium" }] });
  }
  return "{}";
}
