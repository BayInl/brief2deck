# AI-PPT 技术可行性与架构选型报告

> 依据：本地官方文档（/tmp/anna_docs/pages/*）、示例仓库，以及对 npm 包源码的核对（pptxgenjs 4.0.1 tarball 只读、未执行）。标【待验证】的结论必须在 staging 上实测。

## 0. 先说影响架构的几条平台事实

1. **LLM 没有 JSON mode。** `llm.complete/stream` 的参数只有 `messages / systemPrompt / maxTokens / temperature / stopSequences / modelPreferences / thinking`，没有 `response_format`。结构化输出只能靠提示词，加上客户端校验和修复。thinking 默认关闭，这一点对生成 JSON 有利。
2. **流式协议。** `llm.stream` 先推 `{event:'model_token', text}`，最后推 `{event:'complete', stopReason, usage, _meta}`。累计文本超过约 48KB 时，终帧不再带 `content.text`，所以客户端必须自己拼接 token。要显式传 `maxTokens`（建议 6000），否则配额预检会按模型上限扣，额度低的用户会被拒绝。
3. **iframe 里不能直接下载文件。** 示例代码注释写明 "a sandboxed iframe can't reliably save files"。官方给的路径是 `files.upload_init` → PUT 到 R2 预签名 URL → `upload_finalize` → `files.download`，最后一步由宿主页点击一个顶层锚点触发下载。PUT 需要 `csp_overrides.connect-src: ["'self'","https:"]`，aps-files-demo、media-studio 都是这么配的。
4. **share.publish 的定位就是这个场景。** 文档原话是 "a slide-deck App renders HTML slides, uploads them…, then publishes a share link"。快照里要自包含 viewer 的 JS/CSS/字体/图片，并且运行在 `connect-src 'none'` 的沙箱里。
5. **CSP 不允许 `eval / new Function`**（`'wasm-unsafe-eval'` 只放开 WASM）。核对过 pptxgenjs 4.0.1 的 ES 构建，没有用到 eval；jszip 依赖的 setImmediate polyfill 里有一个 `new Function`，但只在传入字符串时才会执行，实际走不到。
6. **pptxgenjs 加载图片的方式。** 传 `path` 时它内部用 XHR 去取，受 connect-src 约束。统一传 `data:` URI 就能避开这个问题。

---

## 1. 内容表示：LLM 输出什么中间格式

| 方案 | 可靠性 | 可编辑 | 导出一致性 | 流式渐进 | 结论 |
|---|---|---|---|---|---|
| **固定版式词表的 JSON deck（JSONL，每页一行）** | 高（枚举版式、有字段上限、可逐页校验和修复） | 高（按字段编辑、换版式、单页重生成） | 高（同一份数据驱动 HTML 和 PPTX 两个渲染器） | 易（按行切分，每行一页） | **推荐** |
| Markdown（Marp 风格） | 中（版式靠约定，表格、图表、统计卡难以表达） | 中 | 中（需要再解析成结构） | 易 | 可作为导入格式 |
| HTML 直出 | 低（容易溢出、样式失控，XSS 要清洗） | 低（要编辑 DOM） | 差（转 PPTX 只能截图） | 中 | 只适合做备选方案 B |

**推荐 deck schema 草案**（坐标系统一为 1280×720 px。1in = 96px，正好对应 pptxgenjs 的 `LAYOUT_WIDE`，即 13.333×7.5in；字号换算为 pt = px × 0.75）：

```ts
type Deck = {
  meta: { title: string; lang: 'zh-CN'|'en'; audience?: string; durationMin?: number };
  theme: { preset: ThemeId; accent?: string /* #RRGGBB，可选覆盖 */ };
  slides: Slide[];
};
type ThemeId = 'minimal'|'business-blue'|'dark-tech'|'warm-paper'|'gradient-pop'|'ink-cn';
type Slide = { id: string; notes?: string /* 演讲者备注 ≤ 300 字 */ } & (
  | { layout:'cover';      title; subtitle?; image?: ImageSlot }
  | { layout:'section';    title; kicker? }
  | { layout:'bullets';    title; bullets: Bullet[] /* 3–6 条 */ }
  | { layout:'two-column'; title; left: Column; right: Column }
  | { layout:'image-text'; title; bullets: Bullet[]; image: ImageSlot; side:'left'|'right' }
  | { layout:'cards';      title; cards: { icon?: IconName; heading; body }[] /* 3–6 张 */ }
  | { layout:'stats';      title; stats: { value; label; note? }[] /* 2–4 个 */ }
  | { layout:'timeline';   title; steps: { label; heading; body? }[] /* 3–6 步 */ }
  | { layout:'comparison'; title; a: Column; b: Column }
  | { layout:'table';      title; header: string[]; rows: string[][] /* ≤6×5 */ }
  | { layout:'chart';      title; chart: { type:'bar'|'line'|'pie'; categories; series:{name;values:number[]}[] }; caption? }
  | { layout:'quote';      quote; author? }
  | { layout:'closing';    title; subtitle? }
);
type Bullet = string | { text: string; sub?: string[] };
type ImageSlot = { prompt: string /* 生图提示词 */; alt: string; src?: string /* data:/blob:，生成后回填 */; r2Key?: string };
```

**主题 tokens：** `{ bg, surface, primary, accent, text, muted, headingFont, bodyFont, radius, decoration: 'none'|'blob'|'grid'|'gradient'|'line' }`，预置 6–8 套。LLM 只能选 `preset`，最多再给一个 accent 色，不允许输出任意 CSS。

**流式实现：**
- 第一步，用 `llm.complete` 生成大纲（maxTokens 约 1000），交给用户确认或编辑。
- 第二步，用 `llm.stream` 按 JSONL 输出，第一行写 meta/theme，之后每行一页。
- 解析器维护一个 buffer，每遇到 `\n` 取出一行，执行 `JSON.parse`；失败时用 `jsonrepair` 修，再失败就把这一页标为"待重试"。容忍 ``` 代码围栏和空行。
- 想做到"当前页标题逐字出现"，可以对未完成的那一行用 `partial-json`（21KB）做增量解析，属于锦上添花。
- 如果 `stopReason==='maxTokens'`，把已完成的页数和最后一个 `id` 回填进提示词，让模型从下一页续写。12 页约 3–5k 输出 token，一般不会触发截断。

## 2. 浏览器内渲染

- **自研固定画布，不用 reveal.js。** 每页是一个 1280×720 的绝对定位舞台，外层用 `transform: scale(min(W/1280, H/720))` 适配窗口。缩略图、编辑区、演示模式复用同一个组件。reveal.js 自带路由、布局和插件体系，体积大，和"同一 schema 双渲染器"的思路冲突，我们只需要翻页和全屏两个功能。
- **版式引擎：** 每个 layout 是一个纯函数 `layout(slide, theme) → Box[]`，Box 包含 x、y、w、h（px）、类型和样式。HTML 渲染器和 PPTX 渲染器都吃这份 Box 列表，坐标从源头上就一致。
- **文字自适应（auto-fit）：** 等 `document.fonts.ready` 之后，对每个文本框在 `[minPx, maxPx]` 区间二分字号，直到 `scrollHeight ≤ clientHeight`。结果缓存成 `fittedFontPx` 供 PPTX 导出使用。如果降到 minPx 仍然溢出，就截断或把这一页自动拆成"（续）"页。pptxgenjs 的 `fit:'shrink'` 只写入不带 fontScale 的 `<a:normAutofit/>`，PowerPoint 要等用户编辑文字后才会缩放，所以导出时必须传显式字号。
- **中文排版：** 字体栈用 `"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui`；设置 `line-break: strict; word-break: normal; overflow-wrap: anywhere; text-wrap: balance`（标题用）。用 `hanging-punctuation`，并在中英文之间插入细空格（可选）。默认不打包中文 webfont：全量 Noto 体积太大，常用 3500 字子集约 1–1.5MB 每字重，生僻字仍会回退。这个子集可以留作发布到 share 时提升一致性的选项（bundle 单文件上限 10MB，总上限 50MB）。
- **主题：** CSS 变量加 `data-theme`。应用自身 UI 跟随 `anna.theme / onThemeChange`（SDK ≥ 0.24），幻灯片主题与之独立。
- **全屏演示：** manifest 加 `"browser_permissions": ["fullscreen", "screen-wake-lock"]`，在用户手势中调用 `stage.requestFullscreen()`，用 `document.permissionsPolicy?.allowsFeature('fullscreen')` 做门控。不支持时降级为 iframe 内的 CSS 伪全屏，加 `window.resize` 最大化。键盘支持 ←/→/空格/Esc，演讲者备注作为侧栏或浮层。

## 3. 导出 PPTX（主交付形式）

**pptxgenjs 4.0.1：** MIT 许可，唯一实质依赖是 jszip。`pptxgen.bundle.js` 约 157KB gzip，`min.js` 约 97KB gzip。用 `import()` 懒加载成同源 chunk，首屏不受影响。

**能力：**
- 原生文本框、形状、表格、图表（bar/line/pie/doughnut，可在 PowerPoint 中编辑数据）。
- `slide.addNotes()` 写演讲者备注；`defineSlideMaster` 定义母版和页码。
- 图片支持 data URI，SVG 会自动生成 PNG 回退。
- **中文字体：** 源码 `genXmlTextRunProperties` 会把 `fontFace` 同时写进 `<a:latin>`、`<a:ea>`、`<a:cs>`，并支持 `lang:'zh-CN'`（会附带 `altLang`），因此只需传 `fontFace:'Microsoft YaHei', lang:'zh-CN'`。Mac 上没有雅黑时，Keynote/PowerPoint 会回退到苹方。【待验证：Mac Keynote 和 WPS 的回退效果】

**浏览器侧生成：** `await pptx.write({ outputType: 'uint8array' })`。不要用 `writeFile`，它依赖 `<a download>`，在沙箱里不可靠。

**下载链路：** `files.upload_init({path:'decks/<id>.pptx', content_type:'application/vnd.openxmlformats-officedocument.presentationml.presentation', size})` → `fetch(put_url, {method:'PUT', headers, body})` → `upload_finalize` → `files.download({path, filename})`。
- 【待验证】APS 是否接受 pptx 的 MIME 类型。
- 【待验证】沙箱是否带 `allow-downloads`。如果带，可以加一个 blob URL 的直接下载作为快路径。

**视觉一致策略：**
- 两个渲染器共用同一份 Box 列表：px/96 换算成英寸，px×0.75 换算成 pt。
- auto-fit 的字号直接复用，并预留 8–10% 余量，因为 PPTX 端字体的度量和网页不同。
- 装饰元素尽量用原生形状（矩形、圆、线、渐变填充）。复杂装饰和 lucide 图标先在 canvas 上光栅化成 2x PNG 的 data URI。
- 图表在 HTML 侧用自写的轻量 SVG，PPTX 侧用原生 chart，配色取同一套 tokens。

**截图型 PPTX（html-to-image / modern-screenshot，约 186–315KB）：**
- 好处是视觉 100% 一致，实现最省事。
- 代价是不可编辑、文字不可搜索、文件更大，在 1920 宽时每页约 300–600KB。不过 foreignObject 方案在 CSP 下可用，图片都是 data:/blob:。
- 定位为"高保真图片版"的次要选项，不做默认。

## 4. 导出 PDF：不值得作为核心功能

- `window.print()` 在没有 `allow-modals` 的沙箱 iframe 中会被浏览器忽略。宿主的 sandbox token 文档没有写【待验证】，大概率不可用。
- jsPDF（4.2.1，min 约 350KB 以上）加截图出来的是位图 PDF，文字不可选，质量一般，体积不小。
- **可行的替代：**
  - (a) 用户用 PowerPoint、Keynote 或 WPS 打开 PPTX，另存为 PDF；
  - (b) 通过 share.publish 发布带 `@page { size: 1280px 720px }` 打印样式的 HTML 链接，用户在新标签页打印。【待验证：外壳加沙箱 iframe 的打印效果】
- 建议定为 P2，时间宽裕再做截图 PDF。

## 5. 图片与零成本视觉

- **默认不生图。** 版式本身要在无图时也好看：大字号层级、色块、几何装饰（blob、网格、斜线）、渐变背景、编号与分隔线、统计大数字，再加 lucide 图标。
- **图标：** 给 LLM 一份约 60 个图标名的白名单，只按需打包对应的 SVG（tree-shaking 后约 1KB 每个）。emoji 只放在 cards 里，作为可选项。
- **AI 生图：** 用户主动开启，并显示预估花费。默认只给封面配一张图，或者每份 deck 最多 3 张。
  - 选型：GPT Image 2 low 只要 1 CU，适合插画风背景；Nano Banana 2 的 0.5K 档为 12 CU；也可让用户选。
  - 一律 `aspect_ratio: '16:9'`，提示词由 schema 的 `image.prompt` 加主题风格后缀拼成。
- **跨域图片处理：**
  - manifest 声明 `img-src: ["'self'","data:","blob:","https:"]` 和 `connect-src: ["'self'","https:"]`（media-studio、web-search-demo 都这么配）。
  - 拿到预签名 URL 后 `fetch` 成 blob，再转 dataURL：前者用于 PPTX，后者用于存档。
  - 预签名 URL 只有约 30 分钟有效，不要持久化。保存 `r2_key`，需要时用 `image.resign` 续签（7 天）。
  - 如果不想放开 https:，可以用 `web.image_fetch` 把图存进 APS，再用 `files.download_url` 访问，但仍然需要放行 img-src。

## 6. 质量控制

**校验分两层：**
- 用 valibot 或 zod/mini 描述 schema（避免整包 zod 的体积）。
- 遵循"先修正，少拒绝"：normalizer 负责截断超长字符串、裁剪数组长度、把未知 layout 映射为 bullets、补全缺失的 id。只有一行完全无法解析时才重试，而且只重生成那一页。重试最多 1 次，失败就降级为 bullets 版式。

**截断：** `stopReason==='maxTokens'` 时续写（见第 1 节）；`contentFilter` 时提示用户改写主题。

**字数上限**（写进提示词，同时在 normalizer 中强制执行）：

| 元素 | 上限 |
|---|---|
| 标题 | ≤ 18 个汉字（约 36 个英文字符） |
| 要点 | 3–5 条，每条 ≤ 28 个汉字 |
| 卡片正文 | ≤ 40 个汉字 |
| 备注 | ≤ 300 字 |
| 表格 | ≤ 6 行 × 5 列 |

**提示词要点：**
- 参数：角色（汇报人身份）、受众、时长换算成页数（约 1 页/分钟）、语气、语言。
- 必须先出大纲；要求版式多样，相邻两页不用同一版式，图表页和统计页数量受限。
- 写明"只输出 JSONL，不要围栏和解释"，并附 2 页 few-shot 示例。
- 图表数据如果不是用户提供的，必须写明"示意数据"。

**额度：**
- 开发阶段用 `anna-app dev --mock-llm` 加 fixtures，参考 recording-replay 文档。
- 真实测试时记录每次调用的 `_meta.quotaConsumed`，按此估算单份 deck 的成本并写进 README。

## 7. 前端工程

**选 Vite + Preact + TS。**
- Preact 约 5KB gzip，比 React 19 的约 60KB 小得多，JSX 开发效率接近；只用 hooks 和 signals 即可。
- 不选 Svelte 也可以，但 AI 编码助手对 React/Preact 生态最熟。
- 不选原生 TS：编辑器状态（大纲、逐页编辑、版式切换、撤销）比较复杂，手写 DOM 成本高。

**和 SDK 的集成：**
- 示例用 `import { AnnaAppRuntime } from "/static/anna-apps/_sdk/latest/index.js"`，这是宿主提供的绝对路径 ESM。Vite 里配置 `build.rollupOptions.external: [/^\/static\/anna-apps\//]`，并设置 `base: './'`。
- 不要写内联 `<script>`：script-src 没有 `'unsafe-inline'`。
- 开发流程是 `vite build --watch` 加 `anna-app dev --mock-llm`，验收前跑一遍 `anna-app validate --strict`。

**测试：**
- vitest 单测：JSONL 流解析器（喂入分片 token）、normalizer、layout→Box 纯函数、单位换算。
- `mountBundle({ manifest, mocks: {'llm.stream': …, 'files.upload_init': …} })` 做集成测试，断言调用序列。
- Playwright 截图回归：每个 layout × 每套主题各一张。
- PPTX 用 python-pptx 回读校验结构；用 LibreOffice headless 渲染成 PNG，与 HTML 截图对比。

---

## 推荐架构 A：JSON Deck + 双渲染器（HTML 预览/演示 + 原生可编辑 PPTX）

```
主题输入 → llm.complete(大纲) → 用户确认/编辑 → llm.stream(JSONL)
   → 流式解析 + normalizer → Deck 状态(storage.* 持久化, files.* 存 pptx/图片)
   → layout 引擎(1280×720 Box[]) ──┬─ HTML 渲染器(预览/编辑/全屏演示)
                                   └─ PPTX 渲染器(pptxgenjs, 懒加载) → files.upload → files.download
   可选：生图(用户开启)；share.publish(自包含 HTML viewer 只读链接)
```

优点：导出可编辑、成本低（主要花费是一次大纲调用加一次流式生成）、逐页可重生成、平台 API 用得比较全面（llm.stream、storage、files、share、全屏）。在 Anna 聊天里 `#mention` 时，用 `system_prompt_addendum` 加 `open_app_view(payload:{topic, audience, pages})` 直接把参数带进窗口。

## 备选架构 B：HTML 直出 + 截图型导出

LLM 按限定的 class 词表逐页输出 HTML 片段，经 DOMPurify 清洗后渲染；导出时用 modern-screenshot 截图，再生成图片型 PPTX 或 jsPDF。视觉上限更高、开发更快，但溢出不可控、不可编辑、PPTX 体积大、修复困难。适合时间极紧时兜底，或者作为 A 的"高保真图片版"导出选项。

---

## 技术风险与验证方法（第 1 天做 spike）

| # | 风险 | 验证方法 |
|---|---|---|
| 1 | 沙箱 token 未知：下载、`print`、`window.open` 可能被禁 | 在 working draft 中逐个调用 `a[download]`、`window.print()`、`window.open`，看控制台报错；主路径固定为 `files.download` |
| 2 | APS 是否接受 pptx 的 MIME，PUT 到 R2 是否需要 connect-src https: | 上传 10KB 的 pptx，走完整个 upload→finalize→download 流程；分别测试不配和配 csp_overrides 的情况 |
| 3 | 模型输出 JSONL 的稳定性（默认模型未知） | 用 10 个主题跑真实调用，统计解析失败率和修复成功率，同时记录 quotaConsumed；必要时用 `modelPreferences` 指定模型 |
| 4 | pptxgenjs 在 CSP 下运行，以及中文字体回退 | 在 draft 中导出一份含图表、表格、备注的 deck，分别用 PowerPoint（Win/Mac）、Keynote、WPS 打开并截图 |
| 5 | auto-fit 字号迁移到 PPTX 后溢出 | 准备一份极端长文本 deck，比较 HTML 截图和 LibreOffice 渲染图，据此调整余量系数 |
| 6 | 全屏在 iframe 和移动端的表现 | 声明 `fullscreen` 后在桌面端测试；检查 `allowsFeature`，确认降级路径可用 |
| 7 | 生图花费失控 | 默认关闭，按张确认，并在 UI 显示 CU；`llm.catalog` 读取实时价格 |
| 8 | share 快照自包含（`connect-src 'none'`） | 发布一份内联图片和 CSS 的 viewer，在未登录浏览器中打开 |

**涉及文件：** /tmp/anna_docs/pages/apps__llm-and-agent.md、apps__app-ui-host-api.md、apps__app-public-share.md、apps__app-ui-browser-permissions.md、apps__app-ui-sdk.md、apps__testing-bundle.md；/tmp/anna_examples_src/anna-executa-examples/examples/anna-app-aps-files-demo/（下载链路）、anna-app-share-demo/bundle/app.js（上传和发布）、anna-app-media-studio/manifest.json（CSP 写法）。
