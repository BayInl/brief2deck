# 汇报成稿 Brief2Deck

Anna staging 上的 App：贴材料，出**数字可追溯**的汇报 PPT，导出原生 `.pptx`。

- App name：**汇报成稿 Brief2Deck**　slug：**`brief2deck`**

## 做什么
1. **材料**：粘贴周报 / 复盘笔记 / 表格（支持 Tab 与 Markdown 表格），选场景、页数。
2. **故事线**：AI 先给出每页标题与版式，你可以改、删、重排，确认后才生成全文。
3. **成稿**：逐页流式生成；编辑器里可改字、换版式、AI 重写本页、撤销。
4. **导出**：原生 PPTX（形状与文本框可编辑、图表为原生图表、含讲稿备注）。

## 可信度设计
- 材料被切成 `S#` 段落与 `T#` 表格；图表/表格数字由代码按列名从表格读取（DataRef），**模型不抄数**。
- 正文数字三档校验：原文逐字 / 可由原文推算 / 无出处（标 `[待补充]`）。
- **AI 核验**：一次额外调用，逐字段对照材料找矛盾与无依据说法；每条必须引用原文片段，代码确认引用存在才展示；采纳时只做最小替换，可撤销。
- 没有材料时不会编造数字，缺口以 `[待补充]` 标出。

## 使用的 Anna 平台能力
`llm.complete / llm.stream`（带 modelPreferences 提示与回退链）、`llm.catalog`（余额）、`storage.*`（稿件库、偏好）、`files.*`（PPTX 下载）、`window.set_title`。

## 额度（CU）使用
| 项 | 标准质量 (MiniMax M3) | 省额度 (Qwen 3.8 Flash) |
|---|---|---|
| 故事线 | ≈ 0.7 | ≈ 0.4 |
| 8 页成稿 | ≈ 1.5 | ≈ 0.6 |
| AI 核验 | ≈ 0.7 | ≈ 0.2–0.5 |
| 单页 AI 重写 | ≈ 0.2–0.5 | ≈ 0.1 |

生成前显示预估，生成后显示实际扣费；版式切换、示例稿件、导出均为 0 CU。开发与真实测试累计约 15 CU，明细见 [`docs/cost-log.csv`](docs/cost-log.csv)，测试记录见 [`docs/test-report.md`](docs/test-report.md)。

## 技术栈
Preact + @preact/signals + Vite + TypeScript；pptxgenjs；vitest（205 个测试）。预览与 PPTX 共用同一套定位盒布局（1280×720）。离线（不在 Anna 内）时自动使用 0 CU 的模拟模型，便于本地开发。

## 开发
```bash
npm i
npm test               # 单元 + DOM 冒烟
npm run build:release  # 发布构建（不含调试视图）
anna-app validate --strict && anna-app apps push
```
设计与调研文档在 `docs/`。
