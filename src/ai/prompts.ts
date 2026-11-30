// Prompt builders. Design notes (product-plan §8.3):
// - Material is passed as numbered slices [S#] / [T#] so every page can cite its sources.
// - Charts/tables are referenced by column names only; numbers are read by code, never copied by the model.
// - Output is strict JSON (storyline: one object; deck: one object per line) for streaming parse.
import type { BriefParams, Material, Slide, Storyline } from "../deck/types";

export function materialBlock(m: Material, maxRows = 30): string {
  const parts: string[] = [];
  if (m.paragraphs.length) parts.push("【段落】\n" + m.paragraphs.map((p) => `[${p.id}] ${p.text}`).join("\n"));
  for (const t of m.tables) {
    const rows = t.rows.slice(0, maxRows).map((r) => r.join(" | "));
    parts.push(`【表格 ${t.id}】${t.name}\n列名：${t.headers.join(" | ")}\n${t.headers.join(" | ")}\n${rows.join("\n")}${t.rows.length > maxRows ? `\n…（共 ${t.rows.length} 行）` : ""}`);
  }
  return parts.join("\n\n") || "（用户没有提供材料，只给了主题）";
}

function briefBlock(p: BriefParams): string {
  return [
    `场景：${p.scene}`,
    p.topic ? `主题：${p.topic}` : "",
    p.audience ? `受众：${p.audience}` : "",
    `页数：约 ${p.pages} 页（含封面和结尾）`,
    p.thesisHint ? `用户最想表达的结论：${p.thesisHint}` : "",
    p.org ? `汇报人/部门：${p.org}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const NUMBER_RULE = `数字规则（最重要）：
- 正文里出现的每个数字，必须是材料原文中的数字，或能由材料中的数字直接算出（差值、比值、占比、增长率）。
- 材料里没有的具体数字，一律写"[待补充]"，绝不编造、估计或补全。没有数字也可以写定性内容。
- 图表和表格不要写任何数字，只引用表格编号和列名（必须与表头一字不差），程序会从原表读取。
事实规则：
- 定性的事实（原因、效果、评价）也只能来自材料，不得自行补充"预算消耗快""ROI承压"之类材料里没有的说法。材料不够时宁可少写一条。
- 标题和结论里的判断必须逐项核对数据（例如说"前三季度未达标"前，先确认每个季度是否都低于目标）。`;

const SCENE_HINT: Record<string, string> = {
  周报: "结构建议：本周结论 → 关键数据 → 进展与问题 → 下周计划。",
  复盘: "结构建议：结论先行 → 业绩现状（数据）→ 问题诊断（原因）→ 下一步行动。",
  述职: "结构建议：核心成绩 → 关键项目与数据 → 能力与方法 → 不足与改进 → 未来规划。",
  提案: "结构建议：问题/机会 → 方案 → 依据与对比 → 收益与成本 → 计划与所需支持。",
  课堂: "结构建议：问题引入 → 核心概念 → 论据/数据 → 结论与讨论。",
  通用: "结构建议：结论先行，按金字塔原理组织：结论 → 分论点 → 论据 → 行动。",
};

export function storylinePrompt(p: BriefParams, m: Material): { system: string; user: string } {
  const hasTables = m.tables.length > 0;
  const system = `你是资深的汇报撰稿人，擅长把零散材料组织成"结论先行"的汇报故事线。
任务：根据用户材料，规划一份约 ${p.pages} 页的汇报，每页给出一个观点句标题。

要求：
1. 封面标题直接写汇报标题，不要加"封面："之类的前缀；其余标题必须是观点句（包含判断或结论，例如"9 月增速放缓，渠道库存是主因"），不超过 24 个字；不要用"背景""概述""数据分析"这类名词标题。
2. 第 1 页是封面（layout: "cover"）；最后一页可以是结尾（layout: "closing"）。
3. 每页选择一种版式 layout：
   - "bullets"：2–4 个要点
   - "stats"：2–3 个关键数字
   - "compare"：左右两方对比
   ${hasTables ? '- "chart"：用材料表格中的数值列画图（柱状/折线/饼图）\n   - "table"：直接展示材料表格' : '- 材料中没有表格，禁止使用 "chart" 和 "table"'}
   版式要有变化，避免连续三页相同。
4. sources：列出这一页依据的材料编号（如 ["S2","T1"]）。
5. intent：用不超过 30 字说明这一页放什么内容。
6. gaps：列出汇报需要但材料里缺少的信息（每条不超过 30 字，可注明页码），没有就给空数组。
7. ${SCENE_HINT[p.scene] ?? SCENE_HINT["通用"]}
8. 不得编造材料中不存在的数字或事实；标题里的判断必须逐项核对材料数据。
9. 只有当这一页引用了材料中的表格（sources 里有 T 开头的编号）时，才能用 chart 或 table。

只输出一个 JSON 对象，不要 Markdown 代码块，不要任何解释。格式：
{"title":"汇报标题","thesis":"一句话核心结论（不超过 40 字）","items":[{"title":"观点句标题","layout":"cover","intent":"…","sources":["S1"],"section":"章节名"}],"gaps":[{"page":4,"text":"缺少老客续约率"}]}`;
  const user = `${briefBlock(p)}\n\n材料：\n${materialBlock(m)}`;
  return { system, user };
}

const SLIDE_SCHEMA = `每页字段：
- 公共：id（与故事线一致）、layout、title（观点句，≤24字）、notes（讲稿备注，口语化，≤80字）、sources（依据的材料编号）
- cover：kicker（≤16字小标题，可用英文）、subtitle（≤40字，写核心结论）
- closing：layout 写 "cover"，并加 "variant":"closing"，title 如"谢谢"，subtitle 如"Q&A"
- bullets：points: [{"head":"≤22字观点","body":"≤40字论据"}]，2–4 条
- stats：stats: [{"value":"只写数字，如 42 或 1,286，缺失写[待补充]","unit":"%/万/家，可空","label":"≤10字","caption":"≤30字，写出处或算法"}]，2–3 个
- compare：left/right: {"head":"≤8字","tag":"≤8字，可空，如 +31%","items":["≤20字", …3–4 条]}
- table：data: {"table":"T1","category":"类别列名","values":["数值列名", …]}，highlight: 要强调的那一行的类别值
- chart：chart: {"type":"bar|line|pie","data":{"table":"T1","category":"类别列名","values":["一个数值列名"]},"line":"可选，作为参考虚线的列名（如目标列）","highlight":"要强调的类别值"}，takeaway: {"label":"≤10字","value":"一个关键数字","text":"≤30字"}`;

const EXAMPLE = `示例（一行一个对象）：
{"id":"s6","layout":"table","title":"上海超额完成，南京缺口最大","data":{"table":"T2","category":"城市","values":["营收（万）","完成率"]},"highlight":"南京","notes":"上海超额完成，南京完成率最低，主要是两家大客户延期。","sources":["T2","S6"]}
{"id":"s3","layout":"chart","title":"7–9 月营收逐月回落，9 月低于目标","chart":{"type":"bar","data":{"table":"T1","category":"月份","values":["营收（万）"]},"line":"月目标（万）","highlight":"9月"},"takeaway":{"label":"9 月 vs 目标","value":"−6.1%","text":"单位：万元，数据来自月度营收表"},"notes":"三个月都超过一千万，但逐月回落，9 月低于目标。","sources":["T1"]}`;

export function deckPrompt(p: BriefParams, m: Material, s: Storyline, onlyIds?: string[]): { system: string; user: string } {
  const items = onlyIds ? s.items.filter((it) => onlyIds.includes(it.id)) : s.items;
  const system = `你是资深的汇报撰稿人。根据已确认的故事线，逐页写出幻灯片内容。

${NUMBER_RULE}

写作要求：每页只讲一个观点，文字精炼具体，不写空话套话；论据尽量引用材料中的事实。
讲稿备注必须与本页内容一致，不得出现与材料矛盾的说法。takeaway 的关键数字优先用百分比或差值，并带单位。
标题不要加"封面：""结尾："等前缀。

${SLIDE_SCHEMA}

${EXAMPLE}

输出格式：按页序，每页输出一个 JSON 对象，一页一行（JSON Lines）。不要数组，不要 Markdown 代码块，不要任何解释。`;
  const outline = items.map((it) => `${it.id} | ${it.variant === "closing" ? "closing" : it.layout} | ${it.title}${it.intent ? ` | ${it.intent}` : ""}${it.sources?.length ? ` | 来源 ${it.sources.join(",")}` : ""}`).join("\n");
  const user = `${briefBlock(p)}\n核心结论：${s.thesis}\n\n故事线（id | 版式 | 标题 | 内容 | 来源）：\n${outline}\n\n材料：\n${materialBlock(m)}`;
  return { system, user };
}

export function rewritePrompt(p: BriefParams, m: Material, slide: Slide, instruction: string): { system: string; user: string } {
  const system = `你是资深的汇报撰稿人。按用户的修改要求，重写一页幻灯片。

${NUMBER_RULE}

${SLIDE_SCHEMA}

保持 id 不变。只有在用户要求时才更换版式（chart/table 只能引用材料中的表格）。
只输出这一页的一个 JSON 对象，不要 Markdown 代码块，不要任何解释。`;
  const user = `${briefBlock(p)}\n\n当前这一页：\n${JSON.stringify(slide)}\n\n修改要求：${instruction || "让表达更精炼、观点更鲜明"}\n\n材料：\n${materialBlock(m)}`;
  return { system, user };
}
