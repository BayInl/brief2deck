// Built-in sample: material + a finished 8-slide deck (0 CU).
// Lets reviewers see the full experience without spending credits, and backs tests.
// All content is fictional.
import type { Deck } from "./types";

export const SAMPLE_MATERIAL = `【华东区 Q3 销售复盘 · 周会材料】
Q3 华东区总营收 3,450 万元，同比增长 18%，完成年度目标的 76%。
7–9 月营收分别为 1,200 万、1,170 万、1,080 万，9 月低于月目标 1,150 万。
Q3 新签客户 1,286 家，上海、杭州合计占 61%；新客营收 1,450 万。
线上直营同比 +31%：小程序复购带动客单价提升，投放 ROI 稳定在 3.2 以上，48 小时履约率 92%。
经销商渠道同比 −4%，9 月渠道库存约 1.8 个月，促销返利占营收 6.5%。
南京完成率 81%，为重点城市中最低，主要受两家大客户延期影响。
Q4 计划：经销商库存降到 1.2 个月以内；南京补招 2 名大客户经理。

月度营收表：
月份\t营收（万）\t月目标（万）
7月\t1200\t1150
8月\t1170\t1150
9月\t1080\t1150

重点城市表：
城市\t营收（万）\t完成率
上海\t1320\t104%
杭州\t860\t92%
苏州\t630\t88%
南京\t640\t81%
`;

export function sampleDeck(now = Date.now()): Deck {
  return {
    id: "sample-q3",
    schema: 1,
    title: "华东区 Q3 销售复盘",
    theme: "biz",
    createdAt: now,
    updatedAt: now,
    meta: { scene: "复盘", audience: "销售 VP · 区域总监", org: "销售运营部", date: "2026.10" },
    thesis: "Q3 达成年度目标 76%，但 9 月增速放缓；Q4 先压降经销商库存、补齐南京缺口。",
    slides: [
      {
        id: "s1",
        layout: "cover",
        kicker: "Q3 REVIEW · 季度复盘",
        title: "华东区 Q3 销售复盘",
        subtitle: "营收同比增长 18%，但 9 月增速放缓；Q4 需要补齐渠道短板",
        sources: ["S1"],
        notes: "开门见山：Q3 整体达标，但 9 月出现放缓信号，今天重点讲原因和 Q4 的两件事。",
      },
      {
        id: "s2",
        layout: "bullets",
        title: "Q3 三个关键结论",
        points: [
          { head: "营收 3,450 万，完成年度目标 76%", body: "7–9 月营收均在 1,080 万以上，季度目标基本达成" },
          { head: "新客贡献 42%，老客复购需关注", body: "新签客户集中在上海、杭州两地" },
          { head: "9 月环比下降 7.7%，渠道库存偏高", body: "经销商备货过多，促销节奏需要与库存联动" },
        ],
        sources: ["T1", "S3", "S5"],
        notes: "三个结论分别对应后面三部分：业绩、增长来源、问题。",
      },
      {
        id: "s3",
        layout: "chart",
        title: "7–9 月营收逐月回落，9 月低于目标",
        chart: { type: "bar", data: { table: "T1", category: "月份", values: ["营收（万）"] }, line: "月目标（万）", highlight: "9月" },
        takeaway: { label: "9 月 vs 目标", value: "−6.1%", text: "单位：万元。数据来自「月度营收表」" },
        sources: ["T1"],
        notes: "三个月都超过一千万，但走势逐月往下。9 月 1,080 万，比月目标低约 6%，原因放在第 5 页渠道部分展开。",
      },
      {
        id: "s4",
        layout: "stats",
        title: "新客成为增长主力",
        stats: [
          { value: "42", unit: "%", label: "新客营收占比", caption: "新客营收 1,450 万 ÷ 总营收 3,450 万" },
          { value: "1,286", label: "Q3 新签客户", caption: "上海、杭州合计占 61%" },
          { value: "[待补充]", label: "老客续约率", caption: "材料中未提供，请补充后再汇报" },
        ],
        sources: ["S3", "S1"],
        notes: "新客贡献四成营收。老客续约率材料里没有，汇报前需要补上。",
      },
      {
        id: "s5",
        layout: "compare",
        title: "线上渠道增长快，经销商渠道压库存",
        left: { head: "线上直营", tag: "+31%", items: ["小程序复购带动客单价提升", "投放 ROI 稳定在 3.2 以上", "48 小时履约率 92%"] },
        right: { head: "经销商", tag: "−4%", items: ["9 月渠道库存约 1.8 个月", "促销返利占营收 6.5%", "备货节奏与终端动销脱节"] },
        sources: ["S4", "S5"],
        notes: "同样的季度，两个渠道走势相反。9 月放缓主要来自经销商库存。",
      },
      {
        id: "s6",
        layout: "table",
        title: "重点城市：上海超额，南京缺口最大",
        data: { table: "T2", category: "城市", values: ["营收（万）", "完成率"] },
        highlight: "上海",
        sources: ["T2", "S6"],
        notes: "上海超额完成；南京 81% 最低，主要是两家大客户延期。",
      },
      {
        id: "s7",
        layout: "bullets",
        title: "Q4 两件事：库存降到 1.2 个月，南京补招 2 人",
        points: [
          { head: "经销商库存降到 1.2 个月以内", body: "按月盯库存周转，促销与库存联动" },
          { head: "南京补招 2 名大客户经理", body: "优先跟进延期的两家大客户" },
        ],
        sources: ["S7"],
        notes: "负责人和截止时间在材料里没有，会上需要确认。",
      },
      { id: "s8", layout: "cover", variant: "closing", title: "谢谢", subtitle: "Q&A", notes: "" },
    ],
  };
}
