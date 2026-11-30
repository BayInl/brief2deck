// Offline responder for development and standalone preview (0 CU).
// Produces responses in exactly the format the real prompts ask for.
import type { LlmRequest } from "./llm";
import { sampleDeck } from "../deck/sample";

export function mockResponder(req: LlmRequest): string {
  const deck = sampleDeck(0);
  if (req.purpose === "storyline") {
    const items = deck.slides.map((s) => ({
      title: s.title,
      layout: s.layout === "cover" && s.variant === "closing" ? "closing" : s.layout,
      intent: s.layout === "chart" ? "柱状图 · 月度营收 vs 月目标" : s.layout === "table" ? "表格 · 四城营收与完成率" : s.layout === "stats" ? "三张数据卡" : undefined,
      sources: s.sources ?? [],
    }));
    // simulate typical model noise: prose + fence
    return "好的，以下是故事线：\n```json\n" + JSON.stringify({ title: deck.title, thesis: deck.thesis, items, gaps: [{ page: 4, text: "缺少老客续约率" }, { page: 7, text: "Q4 行动缺少负责人和截止时间" }] }, null, 2) + "\n```";
  }
  if (req.purpose === "deck" || req.purpose === "deck-continue") {
    const ids = [...req.user.matchAll(/^(s\d+) \|/gm)].map((m) => m[1]);
    return deck.slides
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
