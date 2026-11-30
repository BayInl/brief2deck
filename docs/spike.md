# Spike 结论（第 1 天，staging 真实环境）

- 日期：2026-11-30
- 环境：staging.anna.partners，App `@bayinl/brief2deck`（app_id 320），working draft `0.0.0-draft` rev 3，macOS + Chrome，SDK 0.29.0
- bundle 地址：`https://staging.anna.partners/anna-apps/bayinl/brief2deck/0.0.0-draft/…`（sandbox iframe，opaque origin）
- **额度消耗：0 CU**（测试前后余额都是 1000）

## 结论总表

| # | 未知项（product-plan §10） | 结果 | 结论 / 对实现的影响 |
|---|---|---|---|
| 0 | SDK 连接、CSP、窗口 | ✅ `AnnaAppRuntime.connect()` 成功，`window.set_title`、`window.open_view` 可用 | 运行时动态 `import('/static/anna-apps/_sdk/latest/index.js')` 可行；`open_view` 能打开第二个 view |
| 1 | `connect-src`：R2 上传 | ✅ `csp_overrides.connect-src: ["https:"]` 通过 validate，线上 PUT 成功 | PUT 目标是 `<account>.r2.cloudflarestorage.com`；暂用 `https:`，后续可以收紧为这个显式源 |
| 2 | files 完整链路 + 中文文件名 | ✅ `files.upload_init → PUT → upload_finalize → files.download` | **主下载路径 A 确定**：Chrome 弹出下载，文件名「测试文件 Q3复盘.pptx」正确，74,637 字节与生成结果一致 |
| 2b | `upload.inline` | ✅ 参数 `{filename, mime_type, content_b64, purpose:"user_artifact"}`，返回 `download_url`（R2 预签名） | 备选路径 C 可用。注意 Host API 总表里写的 `bytes_b64/mime` 已过时，以详细参考为准 |
| 3 | sandbox token | Blob `<a download>`：请求到达了 Chrome 下载管理器，但触发了"下载多个文件"权限提示（被关闭，未授权）；`window.open`：✅ 打开新标签页（允许弹窗）；`clipboard.writeText`：❌ Write permission denied（Chrome 会弹权限提示）；`window.print`：调用后无任何对话框（被静默忽略） | 下载只走路径 A（`files.download`）；**复制功能改为只读输入框，让用户手动复制**；**不做基于 print 的 PDF**（与方案 §4.4 一致） |
| 4 | pptxgenjs 在 CSP（无 unsafe-eval）下运行、动态 chunk 加载 | ✅ 动态 `import("pptxgenjs")` 成功；生成含标题、表格、原生柱状图、备注的 PPTX | 本地检查：zip 完整；原生 chart（`chart2.xml`）；notes 正常；`ea typeface="Microsoft YaHei"`。**发现：表格单元格的 `lang` 仍是 `en-US`，导出时需要在表格的 cell 选项上也设 `lang: "zh-CN"`** |
| 5 | share 快照（P1） | 未测 | 第 4 天再测 |
| 6 | 运行时 fetch 自身 bundle | ❌ `fetch('./index.html')` 返回 **HTTP 403** | 符合预期。分享页需要的 JS/CSS 必须在构建时用 `?raw` 内联 |
| 7 | storage 单值上限、并发 | 60KB ✅；256KB ❌ `value_too_large: value JSON 262146 > 262144 bytes`；20 个并发 `storage.get` 全部成功 | **单个 value 硬上限 262,144 字节（256 KiB，按 JSON 序列化计）**。deck 按"index + 每页一个键"分键存储，单值留足余量（目标 < 200KB） |
| 8 | `--mock-llm` 回放 stream 帧 | 未测（本地） | 仍按方案用 App 内 LlmAdapter replay |
| 10 | 默认模型、单价 | 部分：`llm.catalog` 已读到，**尚未做实际调用** | 见下节，影响很大 |
| — | `files.list` / `files.delete` | ✅ 清理了 `spike/` 下 2 个文件 | 级联删除可以直接用 |

## `llm.catalog` 发现（关键）

- 余额字段：`quota.remainingCU`（免费读取）。
- 服务类型数量：text 28、tts 8、stt 7、music_gen 6、video_gen 4、image_gen 3、image_edit 2。
- 当前账号对所有文本模型 `isUserPreferred=false`。
- **标记为 `isPlatformDefault=true` 的文本模型有两个**：
  - `google/gemini-3-flash-preview`：`pricing` 为空对象（单价未公开）
  - `anthropic/claude-sonnet-4.5`：输入 **2586.21 CU / 百万 token**，输出 **12931.03 CU / 百万 token**，不支持 thinking
- 部分文本模型单价（CU / 百万 token，输入 / 输出）：

| 模型 | 输入 | 输出 | thinking 默认开 / 可关 | structured |
|---|---|---|---|---|
| xiaomi/mimo-v2.5 | 120.69 | 241.38 | 开 / 可关 | 否 |
| qwen3.8-flash | 129.31 | 405.17 | 开 / 可关 | 是 |
| google/gemini-2.5-flash-image | 258.62 | 517.24 | 不支持 | 否 |
| xiaomi/mimo-v2.5-pro | 375 | 750 | 开 / 可关 | 否 |
| qwen3.6-flash | 891.11 | 856.12 | 开 / 可关 | 否 |
| openai/gpt-5.6-luna | 344.83 | 1034.48 | 开 / 可关 | 是 |
| minimax/minimax-m3 | 258.62 | 1034.48 | 开 / 可关 | 是 |
| qwen3.7-plus | 1069.32 | 1425.8 | 开 / 可关 | 是 |
| openai/gpt-5-mini | 215.52 | 1724.14 | 开 / 可关 | 否 |
| moonshotai/kimi-k2.5 | 387.93 | 1896.55 | 开 / 可关 | — |
| qwen3.8-max | 1784.48 | 5344.83 | 开 / 可关 | 是 |
| qwen3.7-max | 2224.14 | 6681.03 | 开 / 可关 | 否 |
| **anthropic/claude-sonnet-4.5（默认之一）** | **2586.21** | **12931.03** | 不支持 | 否 |
| anthropic/claude-opus-4.5 / opus-5 | 4310.34 | 21551.72 | 关 / 可关 | — |

### 成本影响（按一份 8 页 deck：故事线约 4k 入 / 1k 出 + 成稿约 5k 入 / 5k 出 估算）

| 实际路由到的模型 | 每份 deck 约 |
|---|---|
| claude-sonnet-4.5 | 9k×2.59 + 6k×12.93 ≈ **101 CU** |
| openai/gpt-5.6-luna | 9k×0.34 + 6k×1.03 ≈ **9.3 CU** |
| qwen3.8-flash | 9k×0.13 + 6k×0.41 ≈ **3.6 CU** |
| xiaomi/mimo-v2.5 | 9k×0.12 + 6k×0.24 ≈ **2.5 CU** |

如果默认走 Sonnet 4.5，方案 §9 的预算（≤265/355 CU）只够跑 3 份左右，**必须在 App 里通过 `modelPreferences` 主动选一个性价比高的模型**，并在 UI 上透明展示。下一步的计价校准（按钮 8/9）要回答两个问题：

1. 不带 hints 时实际路由到哪个模型、`quotaConsumed` 是多少；
2. 带 `modelPreferences.hints` 时能否路由到指定的便宜模型（文档对"hints 和用户偏好谁优先"有矛盾，用户没设偏好时应该是 hints 生效）。

## 计价校准（rev 4，ego-lite 自动化执行，合计 0.18 CU）

明细见 `docs/cost-log.csv`。

| 调用 | hint | 实际模型 / provider | 用量 | 扣费 | 耗时 |
|---|---|---|---|---|---|
| 8a `llm.complete` | 无 | 解析为 `xiaomi/mimo-v2.5` → **`APP_PROVIDER_ERROR` 404：该模型上游已下线** | — | 0 | — |
| 8b `llm.complete` | `qwen3.8-flash` | `qwen3.8-flash` / qwen-intl | 30 入 / 1 出 | 0.01（最低计费） | 1.1 s |
| 8c `llm.complete` | `minimax-m3` | `minimax/minimax-m3` / openrouter | 168 入 / 2 出 | 0.0457 | 1.5 s |
| 9 `llm.stream` | `qwen3.8-flash` | qwen3.8-flash | ~300 出（被 maxTokens 截断） | 0.12 | 首帧 256 ms，总计 4.7 s |

### 结论

1. **默认路由不可用**：不带 `modelPreferences` 时，平台选"默认 provider 中最便宜的模型"，也就是 mimo-v2.5，而它已经在上游下线，所以**每次调用都会失败**。catalog 仍然列出这个模型，说明 catalog 里的"可用"不等于真能调用。
2. **hints 生效**：用户没有偏好时，`modelPreferences.hints[{name}]` 会按子串匹配路由到指定模型。返回值里的 `model` 字段就是实际使用的模型。
3. **catalog 单价准确**：stream 300 token × 405.17 CU/百万 ≈ 0.12 CU，与余额差一致，可以直接拿 catalog 价格做调用前预估。最低计费单位 0.01 CU。
4. **thinking 可以关**：传 `thinking:false` 后 `_meta.thinking.effective.enabled=false`，reason=`requested`。
5. **stream 帧序列**：`started` → `queued` → `model_token`×N → `complete`（带 usage/_meta）→ `end`。实现时 usage 和 quotaConsumed 要从 `complete` 帧取，`end` 只用来表示结束（spike 代码把 `complete` 覆盖掉了，所以上表 stream 的扣费是用余额差算的）。
6. **速度**：qwen3.8-flash 约 65–70 token/s，首帧约 0.3 s。8 页成稿约 5k 输出 token，需要 70–80 s，**必须流式逐页渲染**。

### 对方案的修订（待写回 product-plan）

- **模型策略改为 App 主动指定，并配回退链**：默认 `qwen3.8-flash`（便宜、中文好、支持 structured）→ 出现 `APP_PROVIDER_ERROR` 时依次换 `minimax-m3` → `gpt-5.6-luna`（注意子串会同时命中 luna-pro，它的 thinking 关不掉；需要用完整名称或改选其他模型）。UI 上显示实际模型名和扣费。
- **成本重估**（8 页 deck：故事线约 4k 入 / 1k 出 + 成稿约 5k 入 / 5k 出）：qwen3.8-flash ≈ 9k×0.129 + 6k×0.405 ≈ **3.6 CU**；minimax-m3 ≈ 2.3 + 6.2 ≈ **8.5 CU**。开发期预算按轻量档执行。
- 质量对比（同一份材料分别用 qwen3.8-flash 和 minimax-m3 各生成一次，约 12 CU）放到提示词完成之后。

## 待办

- [x] 计价校准：默认路由 vs hints 路由 + stream（合计 0.18 CU）
- [ ] 导出时给表格单元格设置 `lang: "zh-CN"`
- [ ] `connect-src` 收紧为显式 R2 源（可选）
- [ ] 第 4 天：share 快照（#5）

## 完整文本模型清单（2026-11-30，llm.catalog，CU / 百万 token）

共 28 个，**没有 DeepSeek**。可选的国产 / 低价模型：qwen3.8-flash（129 / 405）、xiaomi/mimo-v2.5（121 / 241，上游已下线）、minimax-m3（259 / 1034）、minimax-m2.7（259 / 1034）、kimi-k2.5（388 / 1897）、kimi-k2.6（578 / 2922）、qwen3.6-flash（891 / 856）、qwen3.7-plus（1069 / 1426）、qwen3.8-max（1784 / 5345）、qwen3.7-max（2224 / 6681）、mimo-v2.5-pro（375 / 750）。
海外：gpt-5.6-luna（345 / 1034）、gpt-5-mini（216 / 1724）、gpt-5.1（1078 / 8621）、gpt-5.3-chat（1509 / 12069）、claude-sonnet-5（1724 / 8621）、claude-sonnet-4.5（默认之一，2586 / 12931）、claude-opus-4.5/5（4310 / 21552）、claude-fable-5.1（8621 / 43103）；Gemini 系列（3-flash-preview 为默认之一、3.5/3.8-flash、2.5-pro 等）单价未公开。
