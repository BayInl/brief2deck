// Prompt builders. Design notes (product-plan §8.3):
// - Material is passed as numbered slices [S#] / [T#] so every page can cite its sources.
// - Charts/tables are referenced by column names only; numbers are read by code, never copied by the model.
// - Output is strict JSON (storyline: one object; deck: one object per line) for streaming parse.
import type { BriefParams, Material, Slide, Storyline } from "../deck/types";
import { materialHasNumbers } from "./normalize";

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

/** Extra rules when the material has no numbers at all (topic-only or purely qualitative material). */
const NO_NUMBER_RULE = `本次材料里没有任何数字（无数字材料规则，优先级最高）：
- 禁止使用 "stats" 版式；标题、结论、要点里都不得出现具体数字（百分比、金额、数量、排名、增幅都不行）。
- 可以写通用的做法、步骤、检查清单，但必须明确是建议（如"建议先……""可以从……入手"），不得写成已经发生的事实、成绩或结论。
- 不要逐条写"[待补充]"占位；正文用定性表述，确实缺的数据只在讲稿里提醒一次，或放进 gaps。`;

/** Writing rules shared by deck and rewrite prompts (no internal traces on slides). */
const WRITING_RULE = `写作规则：
- 内容页标题写判断或结论（如"线上增长快，经销商渠道压库存"），不要只复述卡片上的数字；标题不要加"封面：""结尾："等前缀；不写英文小标题。
- 不要输出 kicker（封面小标题由程序生成）。
- stats 的 caption 写对比基准或口径（如'去年同期 2,924 万''目标 4,540 万'），禁止写材料编号/S1/T1/出处。
- notes：汇报人第一人称要说的话（2–4 句），不描述页面（不写'封面页''本页''结尾页'），不提材料、故事线、S/T 编号。
- 页面上任何文字都不要出现 S1/T1 之类的材料编号，也不要写"来自材料""据故事线"。
- chart 的 takeaway.text 不写"单位：…"（单位由程序从表头读取），也不写数据出处。`;

const SCENE_HINT: Record<string, string> = {
  周报: "结构建议：本周结论 → 关键数据 → 进展与问题 → 下周计划 → 需要的支持。",
  复盘: "结构建议：结论先行 → 业绩现状（数据）→ 问题诊断（原因）→ 下一步行动 → 需要的支持。",
  述职: "结构建议：核心成绩 → 关键项目与数据 → 能力与方法 → 不足与改进 → 未来规划 → 需要的支持。",
  提案: "结构建议：问题/机会 → 方案 → 依据与对比 → 收益与成本 → 计划 → 需要的支持（待决策事项）。",
  课堂: "结构建议：问题引入 → 核心概念 → 论据/数据 → 结论与讨论。",
  通用: "结构建议：结论先行，按金字塔原理组织：结论 → 分论点 → 论据 → 行动。",
};

export function storylinePrompt(p: BriefParams, m: Material): { system: string; user: string } {
  const hasTables = m.tables.length > 0;
  const hasNums = materialHasNumbers(m);
  const system = `你是资深的汇报撰稿人，擅长把零散材料组织成"结论先行"的汇报故事线。
任务：根据用户材料，规划一份约 ${p.pages} 页的汇报，每页给出一个观点句标题。

要求：
1. 封面标题直接写汇报标题，不要加"封面："之类的前缀；其余标题必须是观点句（包含判断或结论，例如"9 月增速放缓，渠道库存偏高"），不超过 24 个字；不要用"背景""概述""数据分析"这类名词标题；不要只是复述数字。
2. 第 1 页是封面（layout: "cover"）；最后一页是"总结与请求"（layout: "closing"）：回顾 2–3 条结论，并提出需要的支持或待决策事项。
3. 每页选择一种版式 layout：
   - "bullets"：2–4 个要点（2 个也可以，不要凑数）；计划、下一步、路径类页面用 bullets
   ${hasNums ? '- "stats"：2–3 个材料里的关键数字' : '- 材料中没有任何数字，禁止使用 "stats"'}
   - "compare"：左右两方对比（前后、新旧、A vs B、一升一降）
   ${hasTables ? '- "chart"：用材料表格中的数值列画图（柱状/折线/饼图）\n   - "table"：直接展示材料表格' : '- 材料中没有表格，禁止使用 "chart" 和 "table"'}
   版式要有变化：bullets 最多 2 页，避免连续三页相同版式。
4. sources：列出这一页依据的材料编号（如 ["S2","T1"]）。
5. intent：用不超过 30 字说明这一页放什么内容。
6. gaps：列出汇报需要但材料里缺少的信息（每条不超过 30 字，可注明页码），没有就给空数组。
7. ${SCENE_HINT[p.scene] ?? SCENE_HINT["通用"]}
8. 不得编造材料中不存在的数字或事实；标题里的数字必须是材料原文中的数字或能直接算出；标题里的判断必须逐项核对材料数据。
9. 只有当这一页引用了材料中的表格（sources 里有 T 开头的编号）时，才能用 chart 或 table。
${hasNums ? "" : `\n${NO_NUMBER_RULE}\n`}
只输出一个 JSON 对象，不要 Markdown 代码块，不要任何解释。格式：
{"title":"汇报标题","thesis":"一句话核心结论（不超过 40 字）","items":[{"title":"观点句标题","layout":"cover","intent":"…","sources":["S1"],"section":"章节名"}],"gaps":[{"page":4,"text":"缺少老客续约率"}]}`;
  const user = `${briefBlock(p)}\n\n材料：\n${materialBlock(m)}`;
  return { system, user };
}

const SLIDE_SCHEMA = `每页字段：
- 公共：id（与故事线一致）、layout、title（观点句，≤24字）、notes（汇报人第一人称要说的话，2–4 句，≤100字）、sources（依据的材料编号）
- cover：subtitle（≤40字，写核心结论）；不要写 kicker
- closing（总结与请求）：layout 写 "cover"，并加 "variant":"closing"，title 写"总结与请求"；points: 2–3 条一句话结论（≤30字，只能复述前面各页标题里的结论，不得引入新事实或新数字）；asks: 1–2 条需要的支持或待决策事项（≤40字）
- bullets：points: [{"head":"≤22字观点","body":"≤40字论据"}]，2–4 条（2 条也可以，不要凑数）；style: "cards" | "list" | "timeline"（计划/下一步/路径/里程碑用 "timeline"）；emphasis: 只有当某一条明显是最关键的时，填它的序号（从 0 开始），否则不写
- stats：stats: [{"value":"只写数字，如 42 或 1,286，缺失写[待补充]","unit":"%/万/家，可空","label":"≤10字","caption":"≤30字，对比基准或口径（如'去年同期 2,924 万''目标 4,540 万'），禁止写材料编号/S1/T1/出处"}]，2–3 个
- compare：left/right: {"head":"≤8字","tag":"≤8字，可空，如 +31%","items":["≤20字", …3–4 条]}
- table：data: {"table":"T1","category":"类别列名","values":["数值列名", …]}，highlight: 要强调的那一行的类别值
- chart：chart: {"type":"bar|line|pie","data":{"table":"T1","category":"类别列名","values":["一个数值列名"]},"line":"可选，作为参考虚线的列名（如目标列）","highlight":"要强调的类别值"}，takeaway: {"label":"≤10字","value":"一个关键数字","text":"≤30字，一句解读，不写单位和出处"}`;

const EXAMPLE = `示例（只示范格式，内容和数字不要照抄；一行一个对象）：
{"id":"s2","layout":"bullets","style":"list","emphasis":2,"title":"Q3 整体达标，但 9 月出现放缓信号","points":[{"head":"营收 3,450 万，完成年度目标 76%","body":"7–9 月营收均在 1,080 万以上"},{"head":"新客成为增长主力","body":"新签客户 1,286 家，上海、杭州合计占 61%"},{"head":"9 月营收跌破月目标","body":"9 月 1,080 万，月目标 1,150 万"}],"notes":"我先讲三个结论：整体达标，新客是主力，但 9 月掉到了目标线以下，这是今天想重点讨论的。","sources":["S1","S2","S3"]}
{"id":"s3","layout":"chart","title":"7–9 月营收逐月回落，9 月低于目标","chart":{"type":"bar","data":{"table":"T1","category":"月份","values":["营收（万）"]},"line":"月目标（万）","highlight":"9月"},"takeaway":{"label":"9 月 vs 目标","value":"−6.1%","text":"三个月里唯一低于目标的月份"},"notes":"三个月都在一千万以上，但一个月比一个月低，到 9 月已经比目标少了约 6%。","sources":["T1"]}
{"id":"s8","layout":"cover","variant":"closing","title":"总结与请求","points":["Q3 整体达标，9 月出现放缓","线上增长快，经销商渠道压库存"],"asks":["确认库存压降的负责人和截止时间","批准南京补招 2 名大客户经理"],"notes":"最后我总结两点，也想请大家支持两件事：明确库存压降的负责人，批准南京补招两个人。","sources":["S1","S7"]}`;

export function deckPrompt(p: BriefParams, m: Material, s: Storyline, onlyIds?: string[]): { system: string; user: string } {
  const items = onlyIds ? s.items.filter((it) => onlyIds.includes(it.id)) : s.items;
  const hasNums = materialHasNumbers(m);
  const system = `你是资深的汇报撰稿人。根据已确认的故事线，逐页写出幻灯片内容。

${NUMBER_RULE}
${hasNums ? "" : `\n${NO_NUMBER_RULE}\n`}
写作要求：每页只讲一个观点，文字精炼具体，不写空话套话；论据尽量引用材料中的事实。
讲稿备注必须与本页内容一致，不得出现与材料矛盾的说法。takeaway 的关键数字优先用百分比或差值，并带单位。
相邻的 bullets 页换用不同的 style（cards / list 交替，计划类用 timeline）。

${WRITING_RULE}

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
${materialHasNumbers(m) ? "" : `\n${NO_NUMBER_RULE}\n`}
${WRITING_RULE}

${SLIDE_SCHEMA}

保持 id 不变。只有在用户要求时才更换版式（chart/table 只能引用材料中的表格）。
只输出这一页的一个 JSON 对象，不要 Markdown 代码块，不要任何解释。`;
  const user = `${briefBlock(p)}\n\n当前这一页：\n${JSON.stringify(slide)}\n\n修改要求：${instruction || "让表达更精炼、观点更鲜明"}\n\n材料：\n${materialBlock(m)}`;
  return { system, user };
}
