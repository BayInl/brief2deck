# Anna 平台能力盘点：面向"AI 做 PPT"App

依据都来自本地文档 `/tmp/anna_docs/pages/*.md`、全量语料 `/tmp/anna_docs/llms-full.txt`（下文写作 L+行号）和官方示例 `/tmp/anna_examples_src/anna-executa-examples/examples/`。本机没装 `anna-app` CLI，所以 CLI 行为全部来自文档，没有实际运行过。

---

## 0. 先说结论（影响产品设计的几件事）

1. **平台有官方的下载通道：`anna.files.download`。** 宿主页面替 iframe 触发浏览器另存为，不受 iframe sandbox 限制（L15327、L15409-15428）。推荐链路是：前端生成 .pptx 的 Blob，经 `files.upload_init`、PUT、`upload_finalize` 存起来，再调 `files.download({path, filename})`。
2. **默认 CSP 不允许显示 AI 生成的图片。** `image.generate` 返回 R2 预签名 https URL，而默认 `img-src 'self' data: blob:`。必须在 `csp_overrides` 里放开 `img-src`。要把图片嵌进 pptx，还得放开 `connect-src` 并能 `fetch` 到图片字节（apps__app-ui-manifest.md；L14353）。
3. **分享页的平台本意就是给幻灯片用的。** 文档原话："a slide-deck App renders HTML slides, uploads them with `files.*`, then publishes a share link"（apps__app-public-share.md）。但 pptx 不在允许类型里，分享只能是 HTML 演示页。
4. **app 侧 `llm.complete` 没有 JSON mode / responseFormat**（只有 Executa 侧 sampling 有）。结构化输出要靠 prompt 约束，再做容错解析和截断续写。
5. **`anna-app dev` 默认就连真实 nexus 并消耗 CU**（只要已登录）。零额度开发必须显式加 `--mock-llm <fixture>` 或 `--no-llm`（apps__local-dev.md "What's not in dev"）。
6. **图片单价差异很大。** GPT Image 2 在 1024x768 low 档 = 1 CU，Nano Banana 2 在 0.5K = 12 CU（reference__model-capabilities.md）。按 1000 CU 的总预算，默认应选前者。

---

## 1. Host API 逐项盘点

### 1.1 SDK 接入
- 只能写 `import { AnnaAppRuntime } from "/static/anna-apps/_sdk/latest/index.js"; const anna = await AnnaAppRuntime.connect();`。这是原生 ESM，**不存在 `window.anna` 全局**，示例都是自己赋值 `window.anna = anna`（apps__app-ui-sdk.md；anna-app-llm-demo/bundle/app.js:8,67）。
- 用 Vite 等打包时，要把这个绝对路径标成 external，不能打进 bundle。
- SDK 各 namespace 默认超时 180 s（L14265），web 是 60 s，tools 是 70 s。
- 连接后可读 `anna.entryPayload`、`runtimeState`、`app.id`（数字 id）、`theme` / `locale`，并可用 `onThemeChange` / `onLocaleChange` 订阅变化。

### 1.2 llm.complete 与 llm.stream（apps__llm-and-agent.md；L14267-14330）
- **请求**：`{messages:[{role, content}], maxTokens?, temperature?(默认0.7), systemPrompt?, stopSequences?, modelPreferences?, thinking?}`。content 可以是字符串、`{type:'text'}` 或 `{type:'image', data|url}`。
- **complete 返回**：`{role, content:{type:'text', text}, model, stopReason:'endTurn'|'maxTokens'|'contentFilter'|'toolUse', usage, _meta:{quotaConsumed, latencyMs, maxTokens:{requested, effective, limitedBy}, thinking}}`。
- **stream 用法**：`for await (const f of anna.llm.stream(req))`。帧类型如下：
  - `{event:'model_token', text}`
  - 可选的 `{event:'reasoning_token'}`
  - 终帧 `{event:'complete', …与 complete 相同}`
  - 示例里还处理了 `{event:'error', message}`（anna-app-llm-demo/bundle/app.js:434-447）
- **输出上限**：complete 走同步通道，上限 8192；stream 上限 65536。累计文本超过约 48 KB 时，终帧省略 `content.text`（带 `_meta.textOmitted`），**必须自己累加 token 帧**。
- **截断**：`stopReason==='maxTokens'` 表示被截断，需要续写。
- **thinking**：程序化调用默认关闭。开启后推理 token 也算在 maxTokens 里，可能出现空文本加 40-50 s 延迟。
- **额度预检**：按 effective cap 做最坏情况预检。不传 maxTokens 时按模型上限预检，余额少的用户会直接 429，所以**必须显式传较小的 maxTokens**。
- **计费**：用 `_meta.quotaConsumed` 实测。`llm.catalog` 只覆盖 image/video/tts/stt，**文本模型单价查不到**（L14271）。

### 1.3 image.*（apps__app-ui-host-api.md §image；apps__app-ui-media.md；L14340-14420）
- **调用**：`generate({prompt, n≤4, size?|aspect_ratio?, model?, params:{resolution, quality, output_format}, fit:'strict'|'nearest'})`。
- **返回**：`{images:[{url, r2_key, width, height}], model, size, sizeAdjusted, ignoredParams, usage}`。
- **URL**：R2 预签名 GET，TTL 约 30 分钟，**不要持久化**。文档示例里的生产域名是 `https://r2.anna.partners/...`（L3249、L3541），staging 域名未知。
- **resign**：`image.resign({r2Keys})`（1-20 个）免费，能续签 7 天。**对象 7 天后被回收**，要长期保存必须拷到 files.*。
- **耗时**：同步出一张 0.5K 图约 5 s；2K/4K 或 high 档要 60-120 s，应改用 `generateAsync` / `generateAwait`（支持 idempotencyKey，失败自动退款）。
- **CSP 写法**：官方示例 media-studio 和 visual-brand 写的是 `"img-src":["'self'","data:","blob:","https:"]`。但这两个示例是 schema 3；schema 4 的校验器是否接受 `https:` 这种 scheme 源**待验证**。
- **取字节嵌入 pptx**：media-studio 是直接 `fetch(result.url)`，配合 `connect-src https:`（anna-app-media-studio/bundle/app.js:1153），说明 R2 大概率配置了 CORS，但仍需实测。
- **价格**（CU/张）：
  - Nano Banana 2（默认模型）：0.5K 12 / 1K 16 / 2K 24，支持 aspect_ratio 16:9
  - GPT Image 2：1024x768 low 1 / medium 7 / high 29，支持自定义尺寸
  - Seedream 5.0 Pro：14
  - 安全拒绝返回 `IMAGE_CONTENT_REJECTED`，不计费

### 1.4 files.*（APS 对象存储，L15305-15460）
- **上传**：
  1. `upload_init({path, content_type, size})` 返回 `{put_url, headers, r2_key}`
  2. 浏览器 `fetch(put_url, {method:'PUT', headers, body})`，Content-Type 必须和 init 时完全一致
  3. `upload_finalize({path, etag, size_bytes})`
- **CSP**：PUT 的目标是 `*.r2.cloudflarestorage.com`，需要放开 `connect-src`。aps-files-demo 写的是 `"connect-src":["'self'","https:"]`。share-demo 没写，只是因为本地 harness 不发 CSP。
- **读取**：`download_url({path, ttl_seconds, disposition})` 返回 `get_url`；`files.download({path, filename})` 由宿主触发保存，`get_url` 不会进入 iframe。
- **计量**：占用户的 APS 存储配额，文档没提到 CU 计费。

### 1.5 upload.*
- `inline` / `negotiate` / `confirm`，单文件 ≤20 MiB，purpose 取值为 `image_input|image_reference|user_artifact`。
- 下载 URL 的 Content-Disposition 只有 image/audio/video/pdf 是 inline，其余都是 attachment（L3460）。
- 有一处矛盾：Host API 总表写的参数是 `{bytes_b64, mime}`，Reference 和 media-studio 写的是 `{filename, mime_type, content_b64}`，以后者为准，待验证。

### 1.6 share.*（apps__app-public-share.md；anna-app-share-demo/bundle/app.js）
- manifest 需声明 `ui.host_api.share:true`。
- 流程：先用 files.* 上传 index.html 和 css/js/图片，再调 `share.publish({paths, entry, title, description?, thumbnail_path?, pub_id?})`，返回 `{pub_id, url, version}`。传 `pub_id` 可在原 URL 上重新发布。
- 查看页里内容跑在 sandbox iframe 中，**`connect-src 'none'`**：查看器的 JS、字体、图片必须全部放进快照，不能外链 R2。
- 限制：快照 ≤100 MB、≤200 个文件、单文件 ≤50 MB；每个用户在每个 app 下 ≤20 个活跃发布；≤10 次/小时。
- 允许类型不含 pptx/pdf。

### 1.7 storage.*（KV）
- 生产环境走 APS，有 etag、if_match、ttl_seconds、metadata、tags；配额按用户全局计算，可用 `storage.quota` 查。
- key ≤1024 字符，每段 ≤128。单个 value 的上限没写数值（只有 `value_too_large` 错误码）。
- 本地 legacy 模式整个 bucket 256 KB。
- 建议：KV 只存 deck 的 JSON 和索引，图片和 pptx 放 files.*。

### 1.8 web.*（L15682-15730）
- `web.search({query, max_results≤50, …})` 返回 `{results:[{title, url, snippet}], quota_consumed}`，**按次计费**。
- `web.fetch({urls 1-10})`：按 URL 计费，响应预算 512 KB，单项失败互不影响。
- `web.image_search`：强制安全搜索。
- `web.image_fetch`：下载到 APS，返回 `get_url`，最低 1 CU 每张，可作为 AI 生图的低价替代。
- 不需要任何声明。

### 1.9 agent.session（"先调研再生成"）
- 服务端工具 `web_search`、`doc_read`（可读 DOCX/PPTX/PDF）、`sheet_read` 不需要声明。
- 默认 `recursion_limit=8`；thinking 默认用 provider 默认值，**偏贵**；每次调用的输出上限会再按上下文的 10% 截一次。
- 帧格式：`run_meta` 帧（含 max_output_tokens）、`sse` 帧（`choices[0].delta.content`）、终帧 `task_complete`（含 truncated / token_usage）。
- 推送通道可能静默断开但服务端照常计费，要配合 `runStatus` / `frames` 恢复，不能盲目重跑。
- `doc_read` 只接受"平台签发的附件 URL"，upload.inline 返回的 URL 算不算未知。
- **建议**：调研由 App 自己编排（`web.search` 加一次 `llm.stream` 汇总），成本可控、帧格式也简单。agent 只在"上传文档转 PPT"这类需要 `doc_read` 的场景用。

---

## 2. 文件下载方案

| 方案 | 依据 | 风险 |
|---|---|---|
| **A（首选）** `files.upload_init`、PUT、`finalize`，然后 `files.download({path, filename:"xx.pptx"})` | L15409-15428，"works regardless of iframe sandbox tokens"；aps-files-demo/bundle/app.js:149,226 | 需要放开 connect-src；占 APS 配额 |
| B Blob 加 `<a download>` 或 `URL.createObjectURL` | 文档里没有出现 | sandbox 是否带 `allow-downloads` 未写明（apps__app-ui-overview.md 只说没有 allow-same-origin） |
| C `files.download_url({disposition:'attachment; filename=…'})` 后用 `<a target=_blank>` / `window.open` 打开 | L15388-15407；share-demo 用了 `target="_blank"` 链接 | 需要 `allow-popups`，且预签名 URL 会暴露在 DOM 里 |
| D 分享链接（HTML 版） | apps__app-public-share.md | 不是 pptx 文件 |

判断方法：在 working draft 里做一个调试页，三个按钮分别走 A/B/C，在 Chrome 和 Safari 下观察是否弹出保存、中文文件名是否正确，并看控制台有没有 sandbox/CSP 报错。这一步 0 CU。

PDF 导出：`window.print` 需要 `allow-modals`，未知。前端用 jsPDF 生成需要打包中文字体，而 bundle 单文件 ≤10 MB，要做字体子集。建议 PDF 列为可选功能。

---

## 3. 聊天内 #mention 集成（apps__app-ui-llm.md；apps__app-manifest.md）

- 用户 #app 时，系统提示会注入 `<user_mentioned_apps>` 块，其中有 tagline、`system_prompt_addendum`（≤4000 字符）和 `<ui_views>`。同时注入三个工具：`open_app_view`、`update_app_view`、`close_app_view`。
- **`open_app_view` 的 `app_id` 必须是数字，slug 会被拒。** 但文档展示的注入块里只有 slug、name、version，没有 id。所以首次 push 拿到数字 id 后，需要写进 addendum（例如"调用 open_app_view(app_id=NNN, view='main', payload={topic, pages, style})"）。这一点待验证。
- iframe 接收 payload：
  - 首次打开时读 `anna.entryPayload`。
  - view 设置 `single_instance:true` 时，再次 open 会合并 payload 并推送 `entry_payload` 事件，用 `anna.on('entry_payload', fn)` 接收（SDK ≥0.19 会自动刷新 `anna.entryPayload`）。
  - `update_app_view(runtime_state_patch)` 触发 `runtime_state_synced` 事件。
- `chat.append_artifact` / `write_message` 已废弃，生成结果没法回写到聊天里。产品上应设计成：聊天负责唤起和下达需求，窗口内完成生成。

---

## 4. manifest、app.json 与审核

- **manifest**：schema 4，`extra="forbid"`。`ui.bundle{format:"static-spa", entry}` 和 `ui.views`（1-16 个）必填。`host_api` 只允许 `credentials`、`share`、`conversation`、`agent` 四个键。schema 3 的方法表（如 `"llm":["complete"]`）在 schema 4 下会被拒，**示例大多是 schema 3，不能照抄**。
- **视图尺寸**：`min_size.h ≤600`，`min_size.w ≤1024`；`default_size` 超过 1440×900 会被压缩。窗口可全屏，App 只会收到一次 resize。
- **app.json**：`slug`、`name`、`version`、`tagline`、`description`、`category`（参考 share-demo/app.json）。
- **Listing**：
  - name 1-120 字符
  - slug 3-80 字符，`^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$`，**创建后不可改**（只有从未发布过的才能 rename-slug）
  - category 选 `productivity` 或 `creative`
  - tagline ≤160 字符；logo 上传 ≤2 MB，转成 256 WebP；截图 ≤6 张（apps__app-listing.md）
- **审核**：重新校验 manifest，**核对商店文案、截图与实际行为是否一致**。声明 `share` 会在商店页显示能力条目。
- **mobile 的代价**：声明 `"mobile"` 后，审核会按硬性清单逐项检查：320 px 宽可用、safe-area、触控目标 ≥44 pt、不能有仅靠 hover 的交互、不能自写 viewport meta（apps__app-mobile.md）。**建议只声明 desktop**，开发几天的周期内不必承担这个审核风险。
- **发布链路**：开发者控制台激活开发者（需浏览器会话），`anna-app account set-handle`，`apps push`（working draft，默认装到自己账号，有 `--no-install-local` 选项），`apps cut 0.1.0`，`submit-review`，管理员批准成 APPROVED 后，其他用户就能直接查找并安装（apps__app-publish.md；L15983-15993）。审核没有 SLA，**要尽早提交**。

---

## 5. 本地零额度开发与真实测试

- **`--mock-llm fixtures/x.jsonl`**：每行一个 MockEntry，例如：
  - `{"ns":"llm","method":"complete","match":{"contentIncludes":"大纲"},"result":{…complete 返回结构…}}`
  - agent 和流式用 `"events":[{"payload":{…}}]`，harness 会自动补上 done 帧
  - image 支持 `match.promptIncludes`
  - 参考 anna-app-llm-demo/fixtures、anna-app-visual-brand/executas/image-poster/fixtures/image.jsonl
  - 没有匹配时返回通用回显；但 media 类调用（含 image.*Async）没有匹配时返回 `not_implemented`
  - `llm.stream` 的 mock 格式没有示例，推测是 `events:[{payload:{event:'model_token', text}}…]`，需本地验证（0 CU）
- **`manifest.dev.mocks`**：按 `"ns.method"` 写静态返回；`dev.seed_storage` 预置存储；发布时会被剥离。
- **CSP 只能线上验证**：harness **不发 CSP 头**，CSP 问题只有在线上 working draft 才会暴露。
- **`--storage aps`**：必须配合真实 bridge，不能和 mock 同时用。测 files/share 时用它，但不要触发 LLM 按钮。
- **校验**：`anna-app validate --strict`（0 CU）会扫描 bundle 里调用了未实现的 `anna.<ns>.<method>`。
- **真实测试**：`anna-app login --host <staging>` 后 `anna-app dev`（LLM 走真实）或 `apps push` 后在 dashboard 里打开 draft。

---

## 6. 额度

- **计费的调用**：llm.*、agent run（包括其中的 web_search 和 doc_read）、image.*、web.search/fetch/image_search/image_fetch、audio/video/music。
- **免费的调用**：llm.catalog（返回 `quota.remainingCU`）、image.resign、agent 的 runStatus/frames、storage/files（只占存储配额）。
- **实测字段**：

| 调用 | 读取的字段 |
|---|---|
| llm | `_meta.quotaConsumed` |
| web.* | `quota_consumed` |
| 异步 image/video | `estimatedCostCU` / `billedCostCU` |
| 同步 image | `usage` / `quota_used`（字段名需实测） |

- **额度不足**：`APP_QUOTA_EXCEEDED`（-32015，HTTP 429），`data` 带 `{requiredCu, remainingCu, requestedMaxTokens}`，可以降低 maxTokens 后重试。UI 上应提示余额，并用 catalog 价格在调用前估算成本。

---

## 7. 平台限制与陷阱

- **长同步调用会被边缘切断**：同步调用走单个挂起的 HTTP 请求，Cloudflare 大约 100 s 断开（L7740 附近，tools.invoke 的说明）。长文本一律走 `llm.stream`，2K 图一律走 async。
- **每窗口并发上限**：每个窗口有在途 RPC 上限，超出返回 `rate_limited`，具体数值未知。并行生图要自己限流（建议 ≤3）。
- **bundle 限制**：总量 ≤50 MB、单文件 ≤10 MB、文件数 <200。pptxgenjs 等库和字体都必须打进 bundle，外链字体会被 CSP 拦截。
- **图片会过期**：图片 URL 30 分钟失效，对象 7 天回收。持久保存的 deck 必须把图片转存到 files.*。
- **share 配额紧**：每小时 ≤10 次、活跃 ≤20 个，"重新发布"应复用 `pub_id`。
- **Executa 不适合本项目**：`tools.invoke` 依赖用户的 Agent 在线，可能遇到 `agent_waking`、`executa_not_deployed`。required Executa 甚至会挡住整个 UI 的加载，生成 PPTX 不要依赖它。
- **thinking 吃预算**：推理 token 会吞掉 maxTokens，保持默认关闭。
- **没有 JSON mode**：要用分段生成（先大纲，再逐页）来降低截断和解析失败的风险。

---

## 必须在 staging 实测的未知项清单

| # | 未知项 | 验证方法 | 预计 CU |
|---|---|---|---|
| 1 | schema 4 是否接受 `img-src`/`connect-src` 写 `https:`；否则需要知道 staging 的 R2 图片域名和 PUT 域名 | 本地 `anna-app validate --strict`；push 后打印 `image.generate` 的 url 和 `upload_init` 的 put_url 的 host | 0（与第 4 项共用一张图） |
| 2 | 在 sandbox iframe 里 `fetch(image.url)` 能否拿到字节（R2 CORS） | draft 里拿 #4 的图 fetch 成 blob，再写进 pptx | 0 |
| 3 | 下载方案 A/B/C 是否可用，pptx 的中文文件名是否正常 | 第 2 节的调试页，在 Chrome 和 Safari 下测试 | 0 |
| 4 | GPT Image 2 low 的实际单价、16:9 自定义尺寸（如 1536x864）的价格、同步延迟；Nano Banana 0.5K 16:9 对照 | 先用免费的 `llm.catalog({serviceType:'image_gen'})` 读 `cuBySizeQuality`，再各生成 1 张 | 约 1-13 |
| 5 | 文本 LLM 的单次成本、默认模型和输出上限、是否强制 thinking | 1 次小 `llm.complete`，加 1 次约 3k token 的 `llm.stream` 大纲生成，记录 `_meta.quotaConsumed` | 约 2-8（估计值） |
| 6 | `llm.stream` 的 mock fixture 格式、截断终帧与 textOmitted 的行为 | 本地 `--mock-llm`；线上复用第 5 项 | 0 |
| 7 | `files.upload_init` 加 PUT 是否被 CSP 或 CORS 拦截 | draft 中上传一个约 100 KB 的 pptx | 0 |
| 8 | `share.publish` 端到端：分享域名、带内嵌图片的 HTML 查看器能否正常播放、OG 缩略图 | 发布 1 次，并用 `pub_id` 重新发布 1 次 | 0（占 2 次/小时额度） |
| 9 | `upload.inline` 的参数名以哪份文档为准 | 上传一个 1 KB 文件 | 0 |
| 10 | 每窗口在途 RPC 上限 | 并发 20 次 `storage.get` 看是否出现 `rate_limited` | 0 |
| 11 | `web.search`、`web.image_search`、`web.image_fetch` 的实际单价 | 各调用 1 次，读 `quota_consumed` | 约 2-4 |
| 12 | #mention 链路：注入块是否带数字 id、addendum 写死 id 后 `open_app_view` 和 payload 是否生效、`entry_payload` 事件 | 在 staging 聊天里 #app 发一句需求 | 约 1-5（一轮主聊天，估计值） |
| 13 | working draft 是否自动装到自己账号；APPROVED 后其他账号能否查找安装 | 执行 `apps push`；审核通过后用第二个账号测 | 0 |
| 14 | `<a target=_blank>` 能否打开分享链接（allow-popups） | 调试页 | 0 |
| 15 | storage 单个 value 的上限（`value_too_large` 阈值） | `--storage aps` 下分别写 256 KB 和 1 MB 的值 | 0 |
| 16 | （可选）`doc_read` 是否接受 `upload.inline` 返回的 URL，只有做"文档转 PPT"才需要 | agent 跑 1 次，`allowed_tools:['doc_read']`，`thinking:false` | 约 3-10 |

实测总预算估计在 **10-40 CU**（第 16 项另计），约占 1000 CU 的 1-4%。建议优先把 0 CU 的项目一次性测完，再测计费项，并把每次的 `quotaConsumed` 记进成本表。
