# 汇报成稿 Brief2Deck：最终产品方案（定稿）

> 本方案的取舍如下：
> - 产品定位和可靠性层来自方案 A（材料成稿）；
> - 范围控制和交付链路来自方案 C（精益 MVP）；
> - 聊天指令协议来自方案 B；
> - "备注即讲稿"来自方案 D。
>
> 两轮审查共提出 3 条 blocker 和 22 条 major（重复的合并计算），已全部处理。处理方式见第 16 节附录。凡是有争议的平台断言，都已对照 `/tmp/anna_docs` 本地文档复核。文档里查不到依据的行为标为【待 spike】，并给出备选。
>
> 本版有五项关键修订：
> 1. 补齐"审核通过后 `apps release`"的发布状态机；
> 2. 0.1.0 只保留可提审的最小集合，第 3 天提审；
> 3. 断流判定改为"长超时，不自动续写"；
> 4. 所有 CU 数字统一由第 8.1 节的公式推出；
> 5. 补上可访问性、隐私与删除、小屏适配、回滚与数据迁移。

---

## 0. 一页摘要

| 项 | 结论 |
|---|---|
| 产品名 / slug | **汇报成稿 Brief2Deck**。slug 首选 `brief2deck`，备选 `brief2deck-ppt`、`deck-from-brief`。第一次 push 时用 `--no-install-local`。`apps rename-slug` 只在"DRAFT/REJECTED、从未发布、零安装"时可用，所以要在第一次安装前确认名称 |
| 一句话定位 | 把周报、复盘笔记、从 Excel 复制的数据表贴进来，先确认一版结论先行的故事线，再拿到一份**数字可追溯到原材料**、在 PowerPoint/WPS 里**能直接改**的原生 PPTX，自带讲稿备注 |
| 目标用户 | 主要用户：手上有材料、要定期汇报的职场人，做周报/月报、项目复盘、述职、方案提案。次要用户：做课堂展示、答辩的学生，走同一条管线 |
| 核心体验（0.1.0） | ① 贴材料，或点"示例材料" → ② 出故事线：观点句标题、版式、引用来源、材料缺口；可以改，也可以跳过 → ③ 流式逐页成稿 → ④ 属性面板编辑，或单页 AI 重写，可回退 → ⑤ 下载 PPTX。0.2.0 增加：分享链接、演示模式、聊天 #mention |
| 核心差异 | 材料按切片编号为 [S#]（段落）和 [T#]（表格），每页标注 sources。**图表和表格的数字由程序从用户表格中取**（dataRef 按列名引用），模型不转抄数字。本地数字校验分三档：原文 / 推算 / 查无出处。没有数据就不出图表 |
| 输出形式 | **P0**：原生可编辑 PPTX，文本、表格、原生图表、讲稿备注都是可编辑对象；另有 App 内 HTML 预览。**P1（0.2.0）**：`share.publish` 只读演示链接、App 内演示模式。PDF 不做，引导用户用 Office/WPS 另存为 |
| 技术路线 | 纯前端静态 SPA（Vite + Preact + TS）加 Host API，不用 Executa。LLM 只输出受限 JSON。layout 引擎生成一份 Box 坐标，同时供 HTML 和 pptxgenjs 两个渲染器使用 |
| AI 调用 | 一份 deck 只有 2 次主调用：故事线用 `llm.complete`，成稿用 `llm.stream`。修改走单页 `llm.complete`。换版式、校验、排版、导出都在本地完成，0 CU。**除了"成稿时 maxTokens 截断后续写一次"（已计入确认前的预估上限），不做任何未经用户确认的扣费** |
| 额度总览 | 按第 8.1 节公式推算，默认 8 页 deck 在轻量档约 2–3.5 CU，在中高档约 11–25 CU。第 1 天用平台默认模型实测后替换这组数字。开发期计划：轻量档 ≤265 CU，中高档 ≤355 CU；400 CU 停止一切非必要调用，硬上限 450，至少留 550 |
| 交付节奏 | 第 3 天 18:00 前 cut 0.1.0 并 submit-review。APPROVED 后立即 `apps release 0.1.0`。0.2.0 用 cut + release 上线，不再走提审。最后用第二个账号重装，验收"他人可用" |

### 与四份候选方案的关系

| 来源 | 采纳 | 不采纳（原因） |
|---|---|---|
| A 材料成稿 | 定位；[S#]/[T#] 切片与 sources；dataRef；数字溯源；故事线确认与材料缺口；PPTX 备注写"待核实"；成本纪律 | 10 版式 × 4 主题（超工期）；自动拆续页（会牵动编辑、撤销和导出）；`clipboard-read` 权限；材料不足 200 字就强制追问 |
| C 精益 MVP | 范围冻结；尽早提审；分享快照用 `?raw` 内嵌；下载回退链；0 CU 示例 deck；`llm.catalog` 余额预检；6 页冒烟测试 | 没有材料时生成"示意数据"图表（与"不编造"原则冲突）；用 `llm.complete` 续写 4000 token |
| B 对话原生 | payload `{v, op, nonce}` 协议；nonce 持久化去重；"再次 open_app_view"作为聊天改稿通道；`set_title` 反馈 | 把聊天入口作为主路径；用正则解析中文指令；运行时 fetch 自身 bundle |
| D 讲稿先行 | 备注即讲稿（默认 ≤80 字，可切换 ≤150 字）；无数据时禁用 chart；按模型分档估算 CU | 全文逐字稿、彩排录音、STT/TTS；靠 `modelPreferences` 切换到便宜模型（文档写明用户偏好总是优先） |

---

## 1. 问题理解

### 1.1 我们如何理解"让用户用 AI 制作 PPT"
用户要的是**能拿去上会、领导要求修改时还能接着改的交付物**，不只是"看起来像 PPT"的东西。我们据此做了三个判断：

1. **内容空洞的根源是缺材料。** 只给一个主题时，模型只能泛泛而谈。所以重点是把用户手里已有的材料组织成故事线，而不是把文字写得更华丽。
2. **导出后不能改，就等于没交付。** 部分工具导出的 PPTX 需要二次调整版式，或者含有位图元素。README 只写我们自己实测得到的对比，商店文案不点名任何竞品。
3. **数字可信是汇报的底线。** 编造一个数字被当场问住，代价远高于"排版普通"。

### 1.2 用户痛点（按优先级）
| 排名 | 痛点 | 对策 |
|---|---|---|
| 1 | 内容空洞，有 AI 味 | 材料优先；标题用观点句；金字塔故事线 |
| 2 | 导出 PPTX 跑版、不能改 | 同一份 Box 坐标驱动两个渲染器；文本、表格、图表都是原生对象；显式写入字号；在 PowerPoint 和 WPS 中实测 |
| 3 | 数字是编的，不基于我的材料 | dataRef 由程序取数；数字三档校验；无数据时禁用 chart；具体数字缺口用"[待补充]"占位 |
| 4 | 改一页要整套重来 | 单页重写（按模型约 0.2–3.6 CU）；换版式在本地完成，0 CU；AI 改动前自动快照 |
| 5 | 额度不透明、导出收费 | 无水印，导出 0 CU；付费按钮旁标注预估区间，执行后显示实际消耗 |
| 6 | 中文字体缺失 | `fontFace` 写入 latin/ea/cs，并设 `lang: zh-CN`；使用系统字体栈 |

### 1.3 竞品格局与切入点
- **设计出身的工具**视觉强。我们几天的工期在视觉上赢不了，所以不拼惊艳，只要求有设计感、不溢出、风格一致。
- **大模型出身的工具**内容逻辑强，但对用户材料的忠实度不稳定。
- **我们的切入点**是在 Anna 上做"材料 → 可信汇报 deck"。评审随手贴一段周报，就能客观核对四件事：内容是否来自材料、图表数字是否与原表一致、无出处的数字是否被标出、PPTX 能不能改。平台的增量价值有三点：
  - 聊天里的材料可以通过 #mention 带入（0.2.0）；
  - 额度透明；
  - `share.publish` 文档原文写的典型用途就是"a slide-deck App renders HTML slides … publishes a share link"（`apps__app-public-share.md`）。

---

## 2. 目标用户与场景

### 2.1 主要用户：手上有材料、要定期汇报的职场人（桌面端）
| 子人群 | 典型材料 | 典型交付 | 核心诉求 |
|---|---|---|---|
| 业务/项目负责人 | 周报要点、从 Excel 复制的数据表 | 周报/月报 6–10 页，项目复盘 10–12 页 | 数字不能错，结论清楚，能改 |
| 个人贡献者 | 年度工作记录、成果清单 | 述职/晋升 10–12 页 | 结构规范，不像 AI 写的 |
| 售前/方案岗 | 需求纪要、能力清单 | 方案提案 8–12 页 | 论证链条清楚 |

### 2.2 次要用户：学生
贴论文摘要或实验数据，场景选"课堂展示/答辩"。走同一条管线，不单独开发功能。

### 2.3 特殊用户：笔试评审
评审会在 10 分钟内完成"安装 → 试用 → 导出 → 打开文件"，花的是评审自己的额度。设计要求：
- 首屏最显眼处放"填入示例材料"和"打开示例 deck（0 CU）"；
- 第一次真实生成必须成功；
- 只给主题时也能得到可看的定性内容（见场景 2）；
- 点击"确认成稿"后，第一页在正常负载下 ≤30 秒出现。全部页面出齐的时间以第 1 天实测为准，对外文案不写具体秒数。

### 2.4 典型场景与用户故事
1. **周五周报**：我从飞书文档复制了 600 字周报要点和一张 5 行的数据表，选"周报 / 直属领导 / 8 页"。故事线里的标题都是结论句，我删掉一页，点"生成"。缩略图逐页出现，第 3 页柱状图的数字和我的表格完全一致。下载 PPTX，在 WPS 里改了一个字就交差了。
2. **只有主题**：我只输入"新人入职培训方案"，App 给出 3 个可以跳过的问题。我跳过后它照样生成：框架、流程、方法这类**定性内容**正常写，只在需要具体数字的地方低调地标"[待补充：培训覆盖人数]"，不会编数字。
3. **单页修改**：领导说"第 4 页改成对比"。我在右侧面板把版式切成 comparison（本地映射，0 CU）。仍不满意，就点"AI 重写本页"，按钮旁显示预估 CU；改坏了可以一键回退。
4. **聊天带入（0.2.0）**：我在 Anna 聊天里讨论完 Q3 复盘，输入"#汇报成稿 把上面的讨论做成 10 页给老板的复盘"。窗口弹出，聊天里转述的要点已经预填，故事线自动生成。横幅提示"完整原始材料请粘贴进来，以获得可溯源的数字"。
5. **会后分发（0.2.0）**：点"分享链接"，把只读演示页发给没到场的同事，对方不用登录就能翻页。不需要了可以撤销链接。

---

## 3. 产品原则

1. **材料优先，绝不编数**：数字只能来自用户材料，或者由材料推算并能在本地验算。没有出处的数字必须让用户看见。定性内容可以写，具体数字缺失时用"[待补充]"。
2. **原生可编辑是交付底线**：PPTX 里的文本、表格、图表都是原生对象，默认不做整页截图。
3. **先确认再花钱**：除了在确认前预估中已含上限的"截断续写一次"，任何扣费都必须由用户点击触发。#mention 的自动执行只到故事线这一步。
4. **AI 只填内容槽位，排版交给程序**：LLM 不输出 HTML/CSS，只能从枚举的版式和主题中选。
5. **局部修改是一等公民**：能在本地做的不调用 LLM；需要 AI 的只动一页；每次 AI 改动都能回退。
6. **额度透明、默认省钱**：显式传 maxTokens，不开 thinking，默认 8 页、讲稿 80 字、不生图、不联网；调用前给区间，调用后显示实际消耗。
7. **基础可访问性**：所有操作都能用键盘完成；图标按钮有可读名称；主题满足对比度要求；生成进度可被读屏播报。
8. **范围服从工期**：0.1.0 只交最小可提审集合；平台未知项先 spike，再写依赖它的代码。

---

## 4. 功能范围

### 4.1 P0（0.1.0 提审的最小集合）
| # | 功能 | 一句话理由 |
|---|---|---|
| 1 | **材料输入**：主题（可选，≤60 字）+ 材料文本框。上限按 token 估算 **≤8k token**（约 6000–8000 个中文字），超出时计数器标红并禁用"生成"，提示用户删减。自动识别 TSV/Markdown 表格生成 [T#]，段落生成 [S#]。实时显示"12 段 · 2 张表 · ≈3.4k token · 预计 ≈x–y CU" | 材料是差异化的根；token 上限保证成本可预估 |
| 2 | **参数**：场景（周报/复盘/述职/提案/课堂/通用）、受众、页数（6/**8**/10/12）、可选的"最想表达的结论"、2 套主题 | 参数少而准 |
| 3 | **材料不足时的可跳过追问**：材料不到 200 字时展开 3 个本地问题，可以"跳过，直接生成"，0 CU | 不挡住只给主题的用户 |
| 4 | **示例入口**：一键填入示例材料（周报 + 数据表）；内置一份 0 CU 示例 deck，可以编辑、导出 | 评审零门槛、零额度也能看到效果 |
| 5 | **故事线**（C1）：核心结论、章节、逐页观点句标题、版式、sources、intent、材料缺口。支持改标题、↑↓ 排序、删除、新增一页、改版式；可勾选"跳过确认直接出稿" | 控制质量和额度的闸门 |
| 6 | **流式成稿**（C2）：缩略图逐张出现；按括号深度做流式解析；坏页先降级为要点页，用户可点"重试本页"；maxTokens 截断时自动续写一次；断流时**不自动续写**（见 8.4） | 有速度感，又不会重复扣费 |
| 7 | **6 种语义版式**：cover（含 closing 变体）、bullets、stats、comparison、table、chart（bar/line/pie）；**2 套主题**：商务蓝、墨韵 | 覆盖汇报刚需。cards、section 和第三套主题放到 0.2.0 |
| 8 | **防编造层**：dataRef 按列名从 [T#] 取数；数字三档校验（带排除规则，见 7.4）；没有 [T#] 时禁用 chart/table | 用程序证明"数字不编造" |
| 9 | **画布渲染**：1280×720 固定舞台，按窗口缩放；二分法调字号；降到最小字号仍溢出时标黄，并提供"AI 精简本页"按钮。不做自动拆续页 | 保证不溢出 |
| 10 | **编辑器**：缩略图 / 舞台 / 属性面板三栏。**在属性面板里用表单做字段级编辑**，不做舞台内联编辑；换版式在本地映射，0 CU；单页 AI 重写（C4，可附一句指令）；用 ↑↓ 按钮排序，支持删除和复制 | 可控，而且工作量可预期 |
| 11 | **单页 AI 快照**：每次单页重写前持久化旧页，每份 deck 保留最近 10 个，刷新后仍可回退。"重新成稿"会另存为新 deck，所以不需要整份快照 | AI 改动具有破坏性，必须能回退 |
| 12 | **讲稿备注**：每页默认 ≤80 字口语要点，可切换为 ≤150 字的"详细讲稿"（会提示成本更高）。可编辑，写入 PPTX notes | 覆盖"上台"环节，额外成本低 |
| 13 | **导出原生 PPTX**：pptxgenjs 懒加载；文本、形状、表格、原生图表、备注、页码；字体为 `Microsoft YaHei`，`lang: zh-CN`；查无出处的数字写进该页备注末尾；下载按回退链执行 | 主交付物 |
| 14 | **持久化与删除**：自动保存（防抖）；最近 deck 列表（≤30 份）；**删除 deck 时级联清理**：storage 中的条目、导出文件，以及已有分享（先撤销） | 让用户有理由回访；隐私闭环 |
| 15 | **额度面板**：顶栏显示本 deck 和本会话的累计 CU，余额来自 `llm.catalog`（免费）；调用前显示区间（estimate.ts），调用后显示 `_meta.quotaConsumed`；额度不足时**只弹窗给降页方案，由用户点击重试** | 额度既是评分项，也是卖点 |
| 16 | **基础可访问性**：Tab/Enter 全程可操作；缩略图用 ↑↓ 选中、Alt+↑↓ 移动；图标按钮带 `aria-label`；进度区域设 `aria-live=polite`；主题对比度达标；PPTX 图表写 altText | 原则 7 |
| 17 | **工程**：manifest schema 4，只声明 desktop，不申请任何 browser_permissions；`validate --strict` 通过；**960×600 到 1092×614 视口下三步流程都可用**（右栏收进抽屉）；LLM 适配器支持依赖注入和录制回放；生产构建不含调试入口 | 交付质量与审核安全 |

### 4.2 P1（0.2.0，按顺序做，可以随时停）
| # | 功能 | 理由 |
|---|---|---|
| 1 | **分享链接**：share.publish 发布自包含快照（预渲染 HTML，外链 nav.js 和 style.css，通过 `?raw` 内嵌）；复用 pub_id；首次发布前确认"将公开"；可撤销 | 0 CU，是平台文档点名的用法 |
| 2 | **聊天 #mention 出稿**：addendum 引导聊天 LLM 调用 `open_app_view(payload {v, op:'create', nonce, ...})`；材料 ≤2000 字，标记为"来自聊天转述"；nonce 去重 | Anna 原生入口；链路不可控，所以放 P1 |
| 3 | **演示模式**：←/→/空格/Esc；在窗口内伪全屏，并提示可以用窗口绿灯全屏；讲稿浮层和本页计时 | 复用舞台组件，0 CU |
| 4 | **补齐推迟项**：cards、section 版式；暖纸主题；"时长 → 页数"换算（约 1.2 页/分钟）；手动编辑的撤销/重做 | 0.1.0 为了提审主动砍掉的部分 |
| 5 | **正文数字成表**：本地抽取"名词 + 数字"对，用户在弹窗中确认后生成 [T#]，从而开放 chart/table，0 CU | 真实材料里的数字多半写在正文中，这样"图表数字等于原文"才能常被看到 |
| 6 | **文件导入**：.txt/.md 直接读；.docx 用 mammoth；.xlsx/.csv 用 SheetJS（只打包读取部分）；全部在前端完成，0 CU | 现实中的材料大多在文件里 |
| 7 | **封面/章节 AI 配图**：默认关闭，逐张确认；用 GPT Image 2 1024×768 low，任务背景给出的价格约 1 CU/张 | 低成本补上视觉短板 |
| 8 | **联网补资料**：只给主题时显示可选开关，默认关闭；1 次 `web.search`（basic，max_results 5）生成 [W#] 切片并附 URL；数字照常校验，外部来源单独标注。**按钮上写明"约 0.5–14 CU"** | 文档写明 web.search 走 tavily→ddgs 的降级链，tavily basic 约 13.8 CU，ddgs 下限 0.5 CU。一次搜索可能比整份轻量档 deck 还贵，所以不放 P0 |
| 9 | **聊天改稿**：再次 `open_app_view(payload {op:'edit', nonce, target, instruction})`；窗口内展示改动对比，用户确认后应用 | 平台感加分项 |

### 4.3 P2（缓冲日有空才做）
- timeline、two-column 版式；
- 本地"AI 味体检"面板：空话词、非观点句标题、要点超长、相邻页版式重复；
- 长材料摘录：材料超过 8k token 时，先做抽取式摘录，数字原样保留；
- App 界面跟随 `anna.theme` 的深浅色；自定义强调色；
- 英文和双语 deck。

### 4.4 明确不做
| 不做 | 理由 |
|---|---|
| 声明 mobile | 有硬性审核清单（320px、safe-area、44pt），对工期只有风险 |
| Executa | 所有计算都能在浏览器内完成；Executa 依赖用户 Agent 在线，设为 required 时会挡住 UI |
| agent.session、conversation.* | thinking 和多轮调用的成本不可控；汇报内容以用户材料为准 |
| LLM 直接输出 HTML/CSS | 溢出不可控，导不出可编辑 PPTX，还有 XSS 风险 |
| 自动拆续页、自由画布拖拽排版 | 牵动页数、撤销和导出 |
| 全文逐字稿、彩排录音、STT/TTS 旁白 | 输出量翻倍，范围失控 |
| 每页 AI 配图、模板市场、套用公司母版 | 与额度评分冲突；OOXML 母版解析超出工期 |
| PDF 原生导出、截图型 PPTX、分享页打印 PDF | 沙箱里的 print 需要 allow-modals，而且分享壳页带标题栏和举报按钮，打印效果不干净；位图无法编辑。统一引导用户用 Office/WPS 另存为 PDF |
| 聊天里用 `update_app_view` 改稿 | 需要 window_uuid，跨对话的作用域不可控；而且 `apps__app-ui-windows.md` 写"patches are not broadcast"，live-bridge 示例却演示了 `{patch}` 推送，两者矛盾。可以作为可选的进度提示通道，但不作为改稿通道 |
| 正则解析中文自然语言指令 | 容易误判。确定性操作走按钮，其余交给 LLM |
| 申请 clipboard-read、microphone、screen-wake-lock | 用不到，只会增加审核暴露面 |

---

## 5. 交互设计

### 5.1 入口
1. **独立窗口（主路径）**：从 Dashboard 打开 view `main`。default_size 1280×800，min_size 960×600。文档说明，在小工作区（<1280×720）首次打开时窗口会自动铺满，最常见的有效视口约为 1092×614。所以布局从第 2 天起就按这个基线验收：宽度 <1100px 时右栏收进抽屉，缩略图栏可以折叠。
2. **聊天 #mention（0.2.0）**：聊天 LLM 摘录要点后调用 `open_app_view`，窗口预填并自动生成故事线。整份成稿仍需用户点击确认。

### 5.2 主流程（独立窗口）

线框中的 CU 数字一律是占位符，运行时由 `estimate.ts` 按"当前模型、输入规模、maxTokens"算出区间。

**首页**
```
┌ 汇报成稿 Brief2Deck ───────────────────────── 余额 812 CU · [?] ┐
│  [ 填入示例材料 ]   [ 打开示例 deck（0 CU）]   [ + 新建汇报 ]        │
│  场景快捷卡： 周报 | 项目复盘 | 述职 | 方案提案 | 课堂展示             │
│  最近的 deck                                                        │
│  ▸ Q3 华东区复盘    10 页 · 11/28 · 花费 x CU   [继续] [导出] [删除] │
│  ▸ 11 月第 4 周周报   8 页 · 11/27 · 花费 x CU   [继续] [导出] [删除] │
└────────────────────────────────────────────────────────────────────┘
```

**① 材料**
```
┌ ①材料 ── ②故事线 ── ③成稿 ───────────────────── 本 deck 0.0 CU ┐
│ 主题（可选）[ 2026 Q3 华东区销售复盘                        ]     │
│ ┌ 材料：粘贴周报 / 纪要 / 从 Excel 复制的表格 ────────────────┐   │
│ └───────────────────────────────────────────────────────────┘   │
│ 识别：14 段（S1–S14）· 2 张表（T1 月度营收 5×4、T2 渠道 4×3）      │
│ ≈3.4k / 8k token                                                 │
│ 场景[项目复盘▾] 受众[管理层▾] 篇幅 (6)[8](10)(12) 页              │
│ 主题风格 [商务蓝▣] [墨韵▢]   我最想表达的结论（可选）[______]       │
│ 讲稿 (•)简要 80 字  ( )详细 150 字                                 │
│ □ 跳过故事线确认，直接出稿                                          │
│                          预计：故事线 ≈x–y CU   [ 生成故事线 → ]  │
└──────────────────────────────────────────────────────────────────┘
```
材料不到 200 字时，在按钮上方展开"补充 3 个问题（可跳过）"卡片，0 CU。

**② 故事线**
```
┌ 核心结论：Q3 华东营收同比 -8%，主因经销渠道萎缩；Q4 转直营可回正 [编辑] ┐
│ 一、结论与现状                                                        │
│  1 [cover]   Q3 华东区复盘                                   ↑ ↓ ✕   │
│  2 [stats]   营收同比 -8%，毛利率持平             来源 T1      ↑ ↓ ✕   │
│ 二、原因                                                              │
│  3 [chart]   下滑集中在经销渠道（-23%）           来源 T2,S4   ↑ ↓ ✕   │
│  …                                                                   │
│ ⚠ 材料缺口：缺少 Q4 预算数字 → 将以“[待补充]”占位                      │
│ [+ 新增一页]   [重新生成 ≈x–y CU]   [确认，生成 8 页 · 预计 ≈x–y CU →] │
└──────────────────────────────────────────────────────────────────────┘
```
- 确认按钮的预估上限已包含"截断后续写一次"的成本。
- 只有材料中存在 [T#] 时，chart 和 table 才可选。

**③ 成稿与编辑**
```
┌ Q3 华东区复盘 | 主题[商务蓝▾] | 快照▾ | 本 deck x CU | [下载 PPTX] ┐
├──────┬───────────────────────────────────────┬─────────────────────┤
│ ▣ 1  │                                       │ 版式 [chart ▾]       │
│ ▣ 2  │      16:9 舞台（自适应缩放，只读）       │ 标题 [__________]    │
│ ▣ 3◀ │   下滑集中在经销渠道（-23%）             │ 数据：T2 · 列[同比]  │
│ ▢ 4  │   ┌ 原生柱状图（数据来自 T2）┐           │ 来源：T2, S4（展开看原文）│
│ 生成中│   └───────────────────────┘           │ 数字：原文 2 · 推算 1（请核对口径）│
│ …    │                                       │      ⚠ 查无出处 1「35%」│
│      │          ◀ 3 / 8 ▶                    │ 讲稿备注 [________]   │
│      │                                       │ AI 重写本页 ≈x–y CU  │
│      │                                       │ [更简洁][改成对比][自定义…]│
└──────┴───────────────────────────────────────┴─────────────────────┘
```
- **流式生成**：缩略图从 ▢ 逐张变成 ▣，舞台跟随最新一页；顶部显示"第 n/8 页 · 已用 x CU"；可以取消，已完成的页保留。
- **编辑**：字段编辑都在属性面板里完成，失焦后重新计算字号。舞台不支持内联编辑。
- **查无出处的数字**只在属性面板中提示，页面本身不标黄，以免污染交付物。
- **下载**：进度依次显示"生成文件 → 上传 → 保存"，然后浏览器开始下载。文件名为清洗后的 `<deck 标题>.pptx`，去掉 `/ \ : * ? " < > |`。

**分享弹窗（0.2.0）**
```
┌ 分享只读演示页 ───────────────────────────────────┐
│ ⚠ 将公开发布，任何持有链接的人都能查看                  │
│ 链接：[ https://…/share/xxxx           ]（已全选）  │
│ 本小时剩余 8/10 次 · 活跃链接 3/20                   │
│ [更新到最新]  [撤销链接]                             │
└───────────────────────────────────────────────────┘
```

### 5.3 状态设计
| 状态 | 表现 |
|---|---|
| 空状态 | 首页三个大按钮加场景快捷卡；最近列表为空时提示"先试试示例" |
| 加载 | 故事线显示骨架屏，可取消；成稿时显示缩略图骨架和"n/8 · 已用 x CU"；导出显示三段进度 |
| 坏页 | 先降级为要点页（0 CU）并标红框，提供"重试本页 ≈x–y CU"按钮。另有偏好"自动修复坏页（每页最多 1 次）"，默认关闭 |
| 响应缓慢 | 首帧超过 150 秒，或两帧间隔超过 120 秒时，显示横幅"响应较慢，仍在等待（服务端可能仍在生成并计费）"，提供[继续等待]和[停止等待，保留已完成 N 页] |
| 已中断 | 收到 `{event:'error'}` 帧，或用户主动停止等待后，显示[续写剩余 N 页 ≈x–y CU]。点击后二次确认，确认框写明"如果原请求仍在运行，可能重复计费"，并附上 `llm.catalog` 两次余额的对比结果 |
| 额度不足 | 按钮旁出现黄条"余额 x CU，本次最多约 y CU"。遇到 `APP_QUOTA_EXCEEDED` 时弹窗显示 requiredCu/remainingCu，提供[改为 6 页重试]，由用户点击，并推荐体验 0 CU 示例 deck |
| contentFilter | 提示"内容被安全策略拦截，请修改材料措辞" |
| 连接中断（`invalid_token` 或宿主断开） | 整页提示"与 Anna 的连接中断，请关闭窗口后重开"；未保存的修改留在内存中，重连后写回 |
| 多窗口写冲突（if_match 失败） | 提示"该 deck 已在另一个窗口修改"，让用户选[加载最新]或[覆盖] |
| 存储配额满（`state_too_large`、配额错误） | 引导用户删除旧 deck 或导出文件 |
| 自动降级 | normalizer 每次降级（如 chart 降为 table）都在属性面板显示"已自动降级：原因" |
| 下载失败 | 按回退链自动降级；最后一级显示已全选的只读链接框，提示"按 ⌘C 复制后在新标签页打开" |
| 分享配额（`share_rate_limited` / `share_limit_exceeded`，0.2.0） | 显示剩余次数，并提示撤销旧链接 |
| 从聊天进入（0.2.0） | 横幅"来自聊天转述：已带入 x 字（可修改）。完整原始材料请粘贴进来，以获得可溯源数字"；payload 缺字段时回到步骤 ①，已有字段预填 |

### 5.4 聊天 #mention 流程（0.2.0）
1. 用户输入 `#汇报成稿 把上面的讨论做成 10 页给老板的复盘`。
2. 聊天 LLM 按 addendum 只摘数字、表格和结论句（≤2000 字），调用 `open_app_view(app_id=<数字ID>, view="main", payload={v:1, op:"create", nonce, topic, materials, scenario, audience, pages})`，然后只回复一句"已在窗口中生成故事线，请确认后出稿"。
3. 窗口读取 `anna.entryPayload`，在 storage 的 `seen_nonces` 中查重。已见过的 nonce 不处理，防止刷新或恢复窗口时重复扣费。新 nonce 则预填材料，标记为 `createdFrom:'chat'`，并自动生成故事线。
4. 改稿时，聊天 LLM 调用 `open_app_view(..., payload={v:1, op:"edit", nonce, target:{slide:3}, instruction})`。single_instance 合并后，窗口收到 `entry_payload` 事件，展示改动对比，用户确认后才应用。
5. **作用域**：single_instance 按 `(user, conversation, app, view)` 去重。所以聊天打开的新窗口在执行 edit 前，先从 storage 恢复最近的 deck，并提示"已在最近的 deck《…》上修改"。
6. 判断送达的依据是收到 `entry_payload` 事件，而不是 `open_app_view` 返回成功（live-bridge 示例明确指出这一点）。窗口标题用 `window.set_title` 反馈进度。

---

## 6. PPT 输出形式

| 形式 | 优先级 | 实现 | 取舍理由 |
|---|---|---|---|
| **原生可编辑 PPTX** | P0 主交付 | pptxgenjs 4.x 懒加载，`write({outputType:'uint8array'})`，经 files.* 上传后由宿主下载 | 职场汇报的硬性验收标准就是"能改"；图表数据直接取自用户原表，在 PowerPoint 里可以编辑 |
| App 内 HTML 预览 | P0 | 自研 1280×720 舞台，缩略图、编辑预览、演示共用同一组件 | 与 PPTX 共用 Box 坐标，预览即导出效果 |
| 讲稿备注 | P0（随 PPTX） | 默认每页 ≤80 字，可切换 ≤150 字，写入 `slide.addNotes()` | PowerPoint 的演示者视图可直接当提词器 |
| **share.publish 只读演示链接** | P1 | 每页预渲染为静态 HTML（preact-render-to-string），外链 `nav.js` 和 `style.css`（构建期用 `?raw` 打进主 bundle）；JS 失效时退化为纵向滚动 | 平台点名的用法，0 CU；pptx 不在 share 允许的类型中，两种形式互补 |
| App 内演示模式 | P1 | 窗口内伪全屏，加讲稿浮层和计时 | 0 CU |
| PDF | 不做 | 引导用户用 Office/WPS 另存为 | 原因见 4.4 |

### 6.1 PPTX 细节约定
- **版面**：`LAYOUT_WIDE`（13.333×7.5 in）对应 1280×720 px，换算关系为 px/96 → in、px×0.75 → pt。
- **字号**：取画布 fit 的结果乘以系数 k 后**显式写入**。k 初值 0.92，用 PowerPoint 和 WPS 实测校准。不用 `fit:'shrink'`，因为 PowerPoint 要等用户编辑后才会缩放。inset 和 lineSpacing 显式设置。
- **字体**：`fontFace: 'Microsoft YaHei'`，`lang: 'zh-CN'`；Mac 上回退到苹方。【待验证：Keynote 中的显示效果，放在缓冲日】
- **表格**：原生 `addTable`，≤6 行 × 5 列，表头用主题主色。
- **图表**：原生 `addChart`（bar/line/pie），配色取自主题 token，并写入 altText（取 takeaway）。HTML 端用自写的轻量 SVG。数值解析规则见 7.4 的 `cellToNumber`。
- **装饰**：只用原生形状（矩形、线、圆）。0.2.0 引入图标时，以 SVG 字符串形式打进 JS，运行时生成 Blob URL 再光栅化，避免 canvas 被跨源资源污染。
- **母版**：`defineSlideMaster` 设置背景和页码，封面和尾页不显示页码。
- **备注**：先写讲稿；如有查无出处的数字，在末尾追加"⚠ 待核实：35%（材料中未找到）"。
- **体积**：不配图时 10 页 <300KB。

---

## 7. 技术方案

### 7.1 总体架构
```
                 ┌──────────── Anna 宿主（Dashboard / 聊天） ─────────────┐
                 │ open_app_view(payload) · files.download（宿主代下载）     │
                 └──────────────┬──────────── postMessage RPC ─────────────┘
┌───────────────────────────────▼──────── sandboxed iframe（静态 SPA）──────────────┐
│ sdk/anna.ts  连接 · call() 包装（CU 记账 / 错误归一 / 在途 ≤3）                       │
│      │                                                                            │
│ material/  切片 S#/T# · 表格识别 · token 估算 · 数字抽取                              │
│      │                                                                            │
│ ai/  LlmAdapter(DI: real | replay) → outline(C1) → deck(C2 stream) → rewrite(C4)   │
│      │       objectScanner（括号深度）→ jsonrepair → valibot → normalizer → dataRef │
│      ▼                                                                            │
│ deck/ 状态(signals) · 快照 · 数字三档校验 ──► store/ storage + files                  │
│      ▼                                                                            │
│ layout/ (slide, theme) → Box[]（1280×720） · fit.ts                                 │
│      ├──► render/html   Stage（缩略图 / 预览 / 演示）                                 │
│      ├──► render/pptx   pptxgenjs（懒加载）→ uint8array → delivery/download 回退链     │
│      └──► render/share  renderToString + nav.js(?raw) → files → share.publish (P1)  │
└────────────────────────────────────────────────────────────────────────────────────┘
```

### 7.2 前端栈
- **Vite + Preact + TypeScript + @preact/signals**：运行时约 5KB，AI 编码助手熟悉 React 生态。
- **依赖全部打进 bundle**：pptxgenjs（动态 `import()`，【spike #4】验证 opaque origin 下能否加载 chunk，失败则改为单文件打包）、jsonrepair、valibot；P1 再加 preact-render-to-string、mammoth、SheetJS。
- **SDK**：`import { AnnaAppRuntime } from "/static/anna-apps/_sdk/latest/index.js"`；Vite 配置 `build.rollupOptions.external: [/^\/static\/anna-apps\//]`，`base: './'`；不写内联 `<script>`。
- **字体**：不外链，字体栈为 `"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui`。
- **CSP**：不使用 `eval` 或 `new Function`。已核对 pptxgenjs 4.0.1 的 ES 构建没有使用；jszip 的 polyfill 只有在传入字符串时才会走到。最终以第 1 天在线上 draft 实测导出为准。
- **调试入口**：`debug.html` 是独立的 Vite 入口，对应 manifest 中额外的 `debug` view。只有设置 `ANNA_DEBUG=1` 时才构建并写进 manifest，供 spike 期间的 working draft 使用。cut 正式版本前，用 `npm run build:release` 重新 push 一个不含 debug view 的版本。这一项写进提审检查清单。
- **依据**：view 的 entry 由 manifest 静态声明，运行时 URL 由宿主生成，用户无法给它追加 `?debug=1`。

### 7.3 模块划分
```
src/
  sdk/        anna.ts（connect、call(ns,method,args)→{data,cu,meta}、错误归一、在途队列≤3）
  material/   chunk.ts、table.ts（TSV/Markdown/对齐空格→T#）、numbers.ts（抽取、归一、排除规则）、tokens.ts
  ai/         adapter.ts（real/replay）、prompts.ts、outline.ts、deckStream.ts、
              objectScanner.ts（括号深度流式取对象）、rewrite.ts、continue.ts、estimate.ts
  deck/       types.ts、schema.ts（valibot）、normalize.ts、convert.ts（版式互转）、
              verify.ts（三档校验 + 安全四则运算解析器）、dataref.ts、cellToNumber.ts、migrate.ts
  layout/     6 个 layout 纯函数（0.2.0 增至 8 个）、themes.ts、fit.ts
  render/     html/Stage.tsx、pptx/exportPptx.ts、share/buildSnapshot.ts（P1）
  delivery/   download.ts（回退链 + 成功路径缓存）、share.ts（P1）
  store/      repo.ts（读写、if_match、防抖、大小检查、级联删除）、snapshots.ts、ledger.ts
  host/       bridge.ts（entryPayload / entry_payload、nonce 去重、set_title）（P1）
  views/      Home、MaterialStep、StorylineStep、Editor、CostBar、Present（P1）
debug/        debug.html + DebugPanel（仅在 ANNA_DEBUG=1 时构建）
share-viewer/ nav.js、style.css（以 ?raw 内嵌，P1）
fixtures/     录制的真实响应（只用虚构材料）
```

### 7.4 Deck 数据模型（TypeScript 草案）
```ts
type SrcId = `S${number}` | `T${number}` | `W${number}`;   // W# 为 P1 联网来源

type Material = {
  origin: 'paste' | 'chat' | 'sample' | 'file';             // chat = 来自聊天转述，溯源面板会提示
  chunks: { id: `S${number}`; text: string }[];
  tables: { id: `T${number}`; caption?: string; header: string[]; rows: string[][] }[];
  web?: { id: `W${number}`; title: string; url: string; snippet: string }[];
};

type LayoutId = 'cover'|'bullets'|'stats'|'comparison'|'table'|'chart'   // 0.1.0
              | 'cards'|'section';                                       // 0.2.0

type OutlineItem = {                // 故事线逐页条目：C1 产出，用户可编辑；C2/C3/降级都要用到
  id: string; sectionIdx: number;
  title: string; layout: LayoutId; sources: SrcId[]; intent: string;
};

type DeckHead = {
  id: string; schemaVersion: 1; createdAt: number; updatedAt: number;
  meta: {
    title: string; coreMessage: string;
    scenario: 'weekly'|'review'|'promotion'|'proposal'|'class'|'general';
    audience: string; lang: 'zh-CN'; pages: number; notesLength: 80 | 150;
    createdFrom: 'window'|'chat'|'sample';
  };
  theme: { preset: ThemeId; accent?: `#${string}` };
  storyline: { sections: { title: string; itemIds: string[] }[]; items: OutlineItem[];
               gaps: string[]; confirmedAt?: number };
  slideOrder: string[];
  cost: { totalCu: number; calls: { kind: 'outline'|'deck'|'continue'|'rewrite'|'image'|'web';
          cu: number; model?: string; effMaxTokens?: number; thinkingReason?: string; at: number }[] };
  share?: { pubId: string; url: string; version: number };
};

type ThemeId = 'biz-blue' | 'ink' | 'warm-paper';     // warm-paper 为 0.2.0

type NumberCheck = { text: string; level: 'source'|'derived'|'unfound'; ref?: SrcId; expr?: string };

type SlideBase = {
  id: string;                       // 与 OutlineItem.id 一一对应
  title: string;                    // 观点句，≤22 字
  sources: SrcId[];
  notes: string;                    // ≤80 或 ≤150 字
  derived?: { value: string; expr: string }[];
  placeholders?: string[];          // "[待补充：…]"
  // 以下由本地计算
  checks?: NumberCheck[];
  fit?: Record<string, number>;
  status?: 'ok'|'pending'|'error'|'degraded';
  degradeReason?: string;
};

type Bullet = { text: string; sub?: string[] };
type Col = { heading: string; points: string[] };

type DataRef = {
  table: `T${number}`;
  category: string;                 // 分类列的列名
  series: string[];                 // 数值列的列名
  categories?: string[];            // 可选：按分类列的值筛选行（不用行下标）
};

type Slide = SlideBase & (
  | { layout: 'cover'; variant?: 'cover'|'closing'; subtitle?: string; presenter?: string; date?: string }
  | { layout: 'bullets'; bullets: Bullet[] }
  | { layout: 'stats'; stats: { value: string; label: string; note?: string }[] }   // 2–4 个，value 必须能命中原文或推算
  | { layout: 'comparison'; a: Col; b: Col }
  | { layout: 'table'; dataRef?: DataRef; header?: string[]; rows?: string[][]; inlineOrigin?: 'convert'|'user' }
  | { layout: 'chart'; chartType: 'bar'|'line'|'pie'; dataRef: DataRef; takeaway: string }
  | { layout: 'cards'; cards: { heading: string; body: string }[] }                  // 0.2.0
  | { layout: 'section'; kicker?: string; quote?: string }                           // 0.2.0
);
```
- **pending 页**只按 OutlineItem 渲染一个占位卡。
- **降级为 bullets 的规则**：标题取 OutlineItem.title；要点取 intent，加上 sources 对应原文的前 3 句；状态记为 `degraded`。

**normalizer 规则**（先修正，尽量不拒绝）：
- 截断超长字段，裁剪数组长度，未知版式降级为 bullets，缺 id 的补上。
- **table**：模型输出必须带 dataRef。只有本地转换（chart 降级）或用户手动编辑才允许内联 header/rows，并用 `inlineOrigin` 标明来源。模型内联的表格改用第一个可用的 T#，没有表格就降级为 bullets。内联数字照常走三档校验。
- **chart**：缺 dataRef 或解析失败时，降级为 table（有表格时）或 bullets。
- **列名匹配**：先精确匹配，再做去空格、全半角归一后的模糊匹配；仍失败就降级并记录原因，不做猜测。

**cellToNumber 规则**（dataref → addChart）：
- 去千分位，统一全角/半角；`12.5%` 转成 0.125，坐标轴标 %；`万`、`亿` 统一换算到同一单位，轴标题写明单位；`-`、`—`、`N/A`、空单元格视为空值。
- 同一列只要有 1 个以上非空值解析失败，这一列就不出图，整页降级为 table。
- 同一系列混用不同单位时降级为 table。
- 饼图遇到负数或空值时改为 bar。

**数字三档校验**（verify.ts，纯本地，0 CU）：
1. **抽取前先排除**：年份（如 2026、2026 年）、日期、季度（Q3）、序号和页码（第 3 页、Top 3、1.）、版本号、"[待补充]"中的内容。中文数词先归一，例如"三成"→30%、"两倍"→2x、"近一半"→约 50%。
2. 其余数字在材料中查找。查找时互认千分位、全半角、`%`、`1.2亿`与`12000万`。命中则标 `source`。
3. 没命中、但在 `derived` 中有声明的数字，用安全四则运算解析器验算：操作数都要在材料里，结果在 ±0.5% 或四舍五入容差内。通过后标 `derived`，界面显示"推算（请核对口径）"，**不显示 ✓**，避免给人虚假的可信感。
4. 其余标 `unfound`，只在属性面板提示，同时写进 PPTX 备注。
5. dataRef 取出的数字天然属于 `source`。

验收要求：用 30 条虚构周报样本做单测，误报率 ≤5%。

### 7.5 主题系统
- **Token**：`{ bg, surface, primary, accent, text, muted, fontHead, fontBody, radius, decoration }`。LLM 只能选 preset。
- **商务蓝 biz-blue（默认）**：白底，深蓝主色，左侧细色条。
- **墨韵 ink（商店首图）**：深墨底，米白字，强调色用提亮后的朱红；具体色值以对比度校验结果为准。
- **暖纸 warm-paper（0.2.0）**：米色底，赭石强调色，圆角卡片。
- **对比度验收**：用脚本校验 token，正文 ≥4.5:1，大标题和图表元素 ≥3:1。
- **截图走查**：0.1.0 共 12 张（6 版式 × 2 主题），0.2.0 增至 24 张，外加"极端长文本"fixture，两种尺寸 1280×800 和 1092×614 都要截。

### 7.6 渲染与导出
- **layout 纯函数**输出 `Box{ id, x, y, w, h, kind:'text'|'shape'|'chart'|'table'|'image', style, field, minPx, maxPx }`。
- **fit.ts**：等 `document.fonts.ready` 后，对每个文本 Box 二分查找字号，结果写入 `slide.fit`，导出时复用。
- **PPTX 渲染**：把 Box[] 映射到 `addText / addShape / addImage / addTable / addChart / addNotes`。
- **下载回退链**（delivery/download.ts），运行时按顺序自动降级，并把成功的路径缓存到 `prefs.downloadPath`：
  - **A（主路径）**：`files.upload_init({path:'exports/<deckId>/latest.pptx', content_type, size})` → `fetch(put_url, {method:'PUT'})` → `upload_finalize` → `files.download({path, filename})`。由宿主触发顶层下载，不受 iframe sandbox 限制。前提是 connect-src 放行 R2 的 PUT host（【spike #1】）。
  - **B**：如果沙箱带 `allow-downloads`，用 Blob + `<a download>`。【spike #3】
  - **C（兜底）**：`upload.inline`，由宿主侧上传，iframe 不发网络请求。返回的下载链接显示在**已全选的只读输入框**里，用户手动复制。不依赖剪贴板 API，也不依赖弹窗。参数名在文档里有两种写法：`{bytes_b64, mime}` 和 `{content_b64, mime_type}`，【spike #2】两种都测。

### 7.7 存储（简化版）
| 位置 | 键 / 路径 | 内容 | 大小控制 |
|---|---|---|---|
| storage | `decks/index` | `[{id,title,scenario,pages,updatedAt,cu}]`，≤30 条 | <10KB |
| storage | `decks/<id>` | `{ head, slides[] }` 整份 deck | 12 页约 20–30KB。写入前检查序列化大小，**超过 56KB 时退化为分键**：slides 拆到 `decks/<id>/s/<sid>` |
| storage | `decks/<id>/mat` | Material | 8k token 上限，约 ≤30KB |
| storage | `decks/<id>/snaps` | 单页 AI 改写前的旧页，≤10 个 | 每个 ≤4KB |
| storage | `prefs`、`seen_nonces`（≤50）、`ledger/<yyyymm>` | 偏好、去重、CU 账本 | 小 |
| files | `exports/<deckId>/latest.pptx` | 最新一次导出，覆盖写 | — |
| files | `shares/<deckId>/…`（P1） | 分享快照 | — |

- KV 单值的建议上限为 64KB（advisory）。一份 deck 只读写 2–3 个键，RPC 次数少，不容易撞上每窗口在途上限（`rate_limited`）。
- 写入防抖 1.5 秒，带 `if_match`。
- **级联删除**：先 `share.revoke`（如有分享），再删 `decks/<id>`、`/mat`、`/snaps`（以及可能存在的 `/s/*`），然后 `files.delete exports/<id>/` 和 `shares/<id>/`，最后更新 index。
- **数据迁移**：读取时按 `schemaVersion` 走 `migrate()`；遇到未知 layout 时，由 normalizer 降级为 bullets，这样旧版本也能读新数据；0.2.0 新增的字段一律设为可选。

### 7.8 Host API 使用清单
| API | 用途 | 计费 |
|---|---|---|
| `llm.complete` | C1 故事线、C4 单页重写 | CU |
| `llm.stream` | C2 成稿、C3 续写 | CU |
| `llm.catalog` | 余额 `quota.remainingCU`、断流后对账 | 免费 |
| `storage.get/set/list/delete` | deck、快照、偏好、账本、nonce | 存储配额 |
| `files.upload_init/upload_finalize/download/delete/list` | PPTX 下载、分享快照 | 存储配额 |
| `upload.inline` | 下载兜底 C | 文档未写明计费，spike 时记录 |
| `window.set_title` | deck 名和进度 | 免费 |
| `share.publish/list/revoke`（P1） | 分享 | 免费；≤10 次/小时，≤20 个活跃 |
| `anna.entryPayload`、`on('entry_payload')`（P1） | #mention 指令 | 免费（聊天轮次计入用户的主聊天额度） |
| `image.generate`（P1） | 封面/章节配图 | 约 1 CU/张 |
| `web.search`（P1） | 联网补资料 | 0.5–14 CU/次（basic） |

不使用：agent.session、conversation.*、tools.invoke、update_app_view 改稿通道。

### 7.9 manifest 要点（schema 4）
```jsonc
{
  "schema": 4,
  "system_prompt_addendum": "…见 8.6（0.2.0 才加入），≤4000 字符…",
  "ui": {
    "bundle": { "format": "static-spa", "entry": "index.html" },
    "views": [{
      "name": "main", "title": "汇报成稿", "default": true, "single_instance": true,
      "min_size": { "w": 960, "h": 600 }, "default_size": { "w": 1280, "h": 800 },
      "max_size": { "w": 2560, "h": 1600 }, "resizable": true,
      "summary_template": "汇报成稿：{topic}"
    }
    /* , { "name": "debug", ... } 仅在 ANNA_DEBUG=1 的 draft 中出现 */],
    "form_factors": ["desktop"],
    "host_api": { "share": true },              // 0.2.0 才加入
    "csp_overrides": { "connect-src": ["https://<spike 读到的 R2 host>"] }
    // 0.1.0 不声明 browser_permissions
  },
  "dev": { "mocks": { /* 0 CU 本地开发 */ } }
}
```
**CSP 策略**（依据 `apps__app-ui-manifest.md`）：
- "只允许显式 `https://host`"这条限制只明确写在 `frame-src` 上。官方 aps-files-demo 的 connect-src 用的是 `["'self'","https:"]`。
- 处理顺序：首选显式 R2 host，第 1 天从 put_url 中读出；如果 host 无法枚举，再验证 `https:`；两者都不通，就走下载兜底 C，分享也随之降级。
- 本地 harness 不下发 CSP，所以本地跑通不能作为证据。
- P1 配图需要 fetch R2 上的图片 URL 再转 dataURL，因此依赖同一条 connect-src。HTML 端用 dataURL 显示，不需要扩展 img-src。

### 7.10 为什么不用 Executa
PPTX 生成、文档解析、数字校验都能在浏览器内完成（导出 <1 秒），不需要重 CPU、私钥或本机能力。Executa 依赖用户 Agent 在线（会遇到 `agent_waking`、`executa_not_deployed`），设为 required 时还会挡住 UI，直接降低"他人能用"的稳定性。官方也建议默认使用 Host API。

---

## 8. AI 流水线

### 8.1 总原则与 CU 估算口径
- **所有调用**都显式传 `maxTokens`（额度预检按它预扣），设 `thinking: false`，**不传 `modelPreferences`**。依据：文档写明"The user's own model preferences ALWAYS override"（llms-full.txt 14307 行）。
- **每次调用记录** `model`、`_meta.quotaConsumed`、`_meta.maxTokens.effective`、`_meta.thinking.reason`，并缓存到 `prefs`。
  - 发现某模型属于 mandatory reasoning 后，该模型的后续调用把 maxTokens 放大到原来的 1.8 倍：C1 改走 `llm.stream`；C2 的上限改为 `min(16000, 1.8 × 基准)`，UI 的预估随之更新。
  - 首次 C1 用 2000 的 maxTokens，以降低第一次就被推理吃光预算的概率。
- **输出可能超过约 1500 token 的调用一律用 `llm.stream`**，避开同步通道的超时风险。
- **CU 估算公式**（estimate.ts 与本文所有表格共用）：

  `CU = (入 token × 入单价 + 出 token × 出单价) / 每 CU 美元价`。每 CU 美元价暂取 $0.005–0.007（未经文档证实，第 1 天用 `_meta.quotaConsumed` 反推校准）。两档参考单价：
  - **轻量档**：$0.3 / $2.5 每百万 token（Flash 类）；
  - **中高档**：$3 / $15 每百万 token（Sonnet 类）。

  第 1 天实测平台默认模型后，把对应档位替换为实测值，并写入 README。遇到未知模型，用中高档作为保守估计，事后显示实际值。0.1.0 不做运行时"学习单价"。
- 新账号默认用什么模型【spike #10】：Executa sampling 文档写的是"未设偏好时用默认 provider 最便宜的活跃模型"，App 侧是否相同以实测为准。

### 8.2 调用清单（N = 页数，默认 8）
| # | 调用 | API / temp | 输入 | 输出 | maxTokens | token（入 / 出） | 预估 CU 轻量 / 中高 | 失败处理 |
|---|---|---|---|---|---|---|---|---|
| 0 | 本地预处理 | — | 材料 | S#/T#、token、追问卡 | — | — | 0 | — |
| C1 | 故事线 | `llm.complete`，0.4（推理模型改走 stream） | system 约 1.2k（金字塔结构、观点句、版式枚举和可用条件、"数字只能来自材料"、只输出 JSON、1 个示例）+ 编号材料（≤8k）+ 参数 | `{title, coreMessage, sections:[{title, items:[{title, layout, sources, intent}]}], gaps[]}` | 2000 | 3–9k / 0.6–1k | 0.3–1.0 / 2.5–8.5 | 去掉围栏后依次尝试 JSON.parse、jsonrepair、提取 `{…}`；失败后用户可点"重试"；仍失败就用本地兜底大纲（按段落分页），0 CU |
| C2 | 整份成稿 | `llm.stream`，0.5 | system 约 2k（精简 schema、字数上限、dataRef 按列名、derived 声明、[待补充]规则、无表格禁用 chart、1 页 few-shot）+ 编号材料 + 确认后的故事线 | 逐页 JSON 对象 | `min(7500, 520×N+400)`，8 页为 4560 | 4–11k / 约 380×N+200（8 页约 3.2k，10 页约 4k；150 字讲稿每页再加约 100） | 8 页：1.3–2.3 / 8.6–16；10 页：1.6–2.7 / 10–19 | 见 8.4 |
| C3 | 续写 | `llm.stream` | 故事线 + 已完成页的 id 和标题 + "从 id=X 之后继续" | 逐页 JSON | `520×剩余页+300` | — | 按剩余页比例计算 | maxTokens 截断时自动续写 1 次，已计入确认前的预估上限；断流后续写需用户确认 |
| C4 | 单页重写 / 坏页重试 / 聊天改稿 | `llm.complete`，0.6 | 精简 system 约 0.8k + 所有页标题 + 本页 JSON + 只带本页 sources 对应的切片（≤1500 字）+ 指令或目标版式 | 单页 JSON | 1000 | 1.5–3k / 0.3–0.6k | 0.2–0.5 / 1.3–3.6 | 解析失败时保留原页，提示"原内容未改动"，用户可再试 |
| — | 换版式 / 主题 / 排序 / 校验 / 排版 / 导出 | 本地 | — | — | — | — | 0 | — |
| P1 | 联网补资料 | `web.search` basic，max_results 5 | 主题 | [W#] | — | — | 0.5–14（以实际 provider_tier 为准） | 失败不计费，退回无联网流程 |
| P1 | 配图 | `image.generate`，GPT Image 2，1024×768，low | 标题 + 风格后缀 + "无文字抽象插画" | 1 张 | — | — | 约 1 | `IMAGE_CONTENT_REJECTED` 时不计费，回退为无图；URL 约 30 分钟过期，拿到后立即转成 dataURL |

**汇总（公式推算，第 1 天替换为实测值）**：8 页 deck（C1 + C2）轻量档约 2–3.5 CU，中高档约 11–25 CU；10 页分别约 2–4 CU、13–27 CU；每次单页重写 0.2–0.5 / 1.3–3.6 CU。

### 8.3 提示词策略
- **结构**：核心结论 → 3–5 个论点 → 证据。标题必须是观点句，禁止用名词作标题。
- **防编造**（写进提示词，同时由程序强制执行）：
  - 具体数字只能来自材料；推算值必须在 `derived` 中写出 expr；
  - 材料里没有的数字写成 `[待补充：xx]`；
  - 定性内容（框架、方法、步骤、建议）可以基于常识组织，但不得冒充材料中的事实；
  - chart/table 必须用 `dataRef{table, category, series}`；没有 T# 时禁止使用 chart/table。
- **多样性**：相邻两页不用同一版式；chart 和 stats 合计不超过 30%；首页用 cover，末页用 cover(closing)。
- **字数**：标题 ≤22 字；要点 3–5 条，每条 ≤28 字；讲稿 ≤80 字（或 ≤150 字）；表格 ≤6×5。
- **格式**：每页输出一个 JSON 对象，对象之间用换行分隔，不加围栏和解释。few-shot 只保留 1 页（带 dataRef 的 chart），以节省输入 token。
- **语言**：zh-CN；中英文之间加空格；数字保持材料原样。
- `responseFormat` 不在 App 侧 `llm.complete/stream` 的签名中（文档只在 Executa sampling 侧给出），不依赖它。

### 8.4 流式解析与容错
1. **自己累加 `model_token` 文本**，不依赖终帧的 `content.text`（累计超过约 48KB 时终帧会省略它）。
2. **objectScanner 按括号深度扫描**：维护 `{}` 深度，跟踪字符串和转义状态，深度回到 0 时取出一个完整对象。这样单行和美化后的多行输出都能兼容，对象之间的杂质文本直接丢弃。取出的对象依次经过 `JSON.parse`、失败时 `jsonrepair`、valibot、normalizer、dataRef 解析、三档校验，然后立即渲染。
3. **修复不了的对象**：对应页按 OutlineItem 降级为要点页（`degraded`，0 CU），显示"重试本页"按钮，由用户点击触发 C4。只有用户开启偏好后才自动重试。
4. **终帧 `stopReason`**：
   - `maxTokens`：自动走 C3 续写 1 次（预估中已含），UI 显示"正在续写剩余 N 页"；
   - `contentFilter`：提示用户修改措辞。
5. **断流判定**（依据 `apps__llm-and-agent.md` §3.4：排队可能长达 120 秒；静默期间服务端照常执行并计费；"Never treat a silent stream as the run failed"）：
   - 首帧超时 ≥150 秒，帧间超时 ≥120 秒。超时后只显示"响应较慢"横幅，**继续监听迭代器**。
   - 只有收到 `{event:'error'}` 帧，或用户主动点击"停止等待"，才进入"已中断"状态。续写按钮需要二次确认，确认框中展示间隔 30 秒查询的两次 `llm.catalog` 余额，余额仍在下降时警告"原请求可能仍在运行"。
   - **绝不自动整份重跑。**
   - 【spike #8b】检查 SDK 的 RpcStream 有没有补帧或恢复机制。如果 llm.stream 实测不可靠，备选方案是把 C2 拆成 ⌈N/4⌉ 次 `llm.complete`，每批 ≤4 页、maxTokens ≤2500。每批结果确定，进度按批推进，总成本基本不变，只是多出每批重复的 system 输入。
6. **用户取消**：停止消费迭代器，已完成的页保留。

### 8.5 额度与限流错误
- `APP_QUOTA_EXCEEDED`（-32015）：读取 `requiredCu` 和 `remainingCu`，弹窗给出"改为 N 页"方案，**由用户点击重试**。
- `rate_limited`：指数退避，最多 2 次，不涉及额外扣费。全局在途调用 ≤3。

### 8.6 system_prompt_addendum 草案（0.2.0，≤4000 字符）
> 「汇报成稿」是把材料做成 PPT 的窗口应用。用户提到它，并要求做 PPT、汇报或幻灯片时：
> 1. 不要在聊天里写幻灯片正文。
> 2. 从对话中摘录关键材料：只摘数字、表格（用 Markdown）和结论句，数字和名称不改写，总量 ≤2000 字。不要编造任何数字。没有材料时只给 topic。
> 3. 调用 `open_app_view(app_id=<NNN>, view="main", payload={v:1, op:"create", nonce:<8 位随机字母数字>, topic, materials, scenario:"weekly|review|promotion|proposal|class|general", audience, pages:6-12})`。
> 4. 用户要求修改已有 deck 时，调用 `open_app_view(app_id=<NNN>, view="main", payload={v:1, op:"edit", nonce, target:{slide:<页码>}, instruction:<用户原话>})`。
> 5. 调用后只用一句话请用户去窗口确认。返回 app_not_installed 时引导用户安装；返回 bundle_not_ready 时不要重试。
>
> `<NNN>` 是数字 app_id：第一次 push 后从 `anna.app.id` 读取（dispatcher ≥0.25），回填到 addendum。

---

## 9. 额度预算

### 9.1 纪律
1. **mock 优先**：npm 脚本 `dev` 固定为 `anna-app dev --mock-llm …`。登录后，`anna-app dev` 默认会连真实服务并扣费，所以真实调用只走单独的 `dev:real`。
2. **录一次，回放多次**：真实响应（含 stream 帧）录成 fixture，通过 App 内 LlmAdapter 的 replay 回放。原因是 `--mock-llm` 能否逐帧回放 stream 没有文档保证【spike #8】。
3. **本地 harness 的差异**：legacy 模式下 storage 是一个 256KB 的 runtime_state，`files.*` 不可用；`--storage aps` 不能和 `--mock-llm` 同时用。因此：
   - 本地只测 UI 和解析逻辑；
   - 存储和下载链路只在线上 draft 上用 debug view 测；
   - `dev:aps` 脚本通过构建变量把所有 LLM 调用强制短路到 replay，防止误点生成造成扣费。
4. **开发账号保持出厂默认模型，不改设置**，让调优和成本测量都基于评审的真实环境。第二个模型只用于兼容性冒烟。每次调用都记录 `model`。
5. **固定评测集**：6 份**虚构**材料（周报+表、复盘+2 表、述职、提案、课堂、只给主题），冒烟固定为 6 页短材料。改动先用 replay 跑通，再上真实调用。
6. **账本**：App 内 ledger，加上 `docs/cost-log.csv`（时间、调用类型、页数、输入 token、model、effMaxTokens、quotaConsumed）。每天开工前用 `llm.catalog` 对账。
7. **档位判定**：第 1 天实测一份 8 页等效 deck 的成本。≤5 CU 按轻量档计划执行，否则按中高档计划执行，即调优降为 4 份材料 × 1 轮，讲稿默认 80 字，few-shot 保留 1 页。

### 9.2 开发期明细（两档计划）
| 阶段 | 内容 | 轻量档计划 CU | 中高档计划 CU |
|---|---|---|---|
| 第 1 天 spike（0 CU 项） | CSP、下载 A/B/C、share、storage、动态 chunk、llm.catalog | 0 | 0 |
| 第 1 天计价校准 | 1 次小 complete + 1 次约 3k 输出的 stream（故意截断） | 10 | 10 |
| 第 2–3 天提示词调优 | 轻量档 6 份 × 2 轮 × 约 3；中高档 4 份 × 1 轮 × 约 18 | 45 | 80 |
| 单页重写 / 续写路径 | 轻量档 15 次重写 + 2 次截断；中高档 8 次 + 1 次 | 15 | 35 |
| working draft 端到端冒烟（6 页） | 轻量档 6 次；中高档 4 次 | 15 | 40 |
| 回归与商店截图 | 截图素材录成 fixture 复用 | 10 | 40 |
| #mention 联调（P1） | create/edit 各 2–3 次，含聊天轮次；先用 2k 字 payload 测 | 50 | 50 |
| 联网补资料验证（P1） | 1 次 basic，记录 provider_tier | 15 | 15 |
| 配图验证（P1） | ≤3 张 1024×768 low | 5 | 5 |
| 机动 | 平台异常、驳回后重测 | 100 | 80 |
| **合计** | | **≤265** | **≤355** |

**按天的累计计划（不含机动）**：
| 截止 | 轻量档 | 中高档 |
|---|---|---|
| 第 1 天 | ≤15 | ≤15 |
| 第 3 天 | ≤90 | ≤170 |
| 第 4 天 | ≤120 | ≤200 |
| 第 5 天 | ≤165 | ≤275 |

**止损规则**：
- 当日累计超过当天计划值的 120%：立即冻结提示词调优，只修 bug；
- 累计达到 400 CU：停止一切非必要的真实调用；
- 硬上限 450 CU，保证至少剩余 550 CU。

审核员和其他用户花的是他们自己的额度，不计入以上预算。

### 9.3 终端用户每份 PPT 的成本（公式推算，第 1 天替换为实测值）
| 场景 | 轻量档 | 中高档 |
|---|---|---|
| 8 页（默认）：故事线 + 成稿 | 约 2–3.5 CU | 约 11–25 CU |
| 10 页：故事线 + 成稿 | 约 2–4 CU | 约 13–27 CU |
| 每次单页重写 | +0.2–0.5 | +1.3–3.6 |
| 导出、换版式、校验、分享、演示 | 0 | 0 |
| P1 配图 / 联网 | 约 1/张；0.5–14/次 | 同左 |

**目标**：在平台默认模型上，8 页 deck ≤5 CU。实测超过时依次收紧：few-shot 删到 0、默认 6 页、材料上限降到 6k token。README 和 UI 不承诺固定数字，统一写成"在平台默认模型 <model> 上实测 x CU，模型越贵消耗越高"。

### 9.4 UI 上的额度记账
- **调用前**：estimate.ts 用公式加模型单价表（默认模型为实测值，未知模型按中高档）给出区间。上限 = 输入估算 + maxTokens 全部用满（C2 另含一次续写）。
- **调用后**：把 `_meta.quotaConsumed` 写入 `head.cost` 和 ledger，顶栏实时累加。
- **余额低于本次预估上限的 2 倍时**，按钮旁出现黄条提示。

---

## 10. 未知项与验证计划（第 1 天，结论写入 `docs/spike.md`）

spike 在 working draft 的 debug view 中进行，先测完全部 0 CU 项。

| # | 未知项 | 验证方法 | 通过标准 | 备选 | CU |
|---|---|---|---|---|---|
| 1 | connect-src：显式 R2 host 是否稳定，`https:` 能否同时通过 validate 和线上 CSP | 打印 put_url 的 host；push 两版 manifest 分别测 PUT 和 GET | 显式源可以 PUT | 改用 `https:`；仍不行就走兜底 C，分享和配图降级 | 0 |
| 2 | files 完整链路（pptx MIME、中文文件名）；upload.inline 的两种参数写法 | 上传 10KB pptx → finalize → download，Chrome 和 Safari 各测一次；inline 两种参数都调一次 | 浏览器开始下载，文件名正确，PowerPoint 能打开 | B / C | 0 |
| 3 | sandbox token（allow-downloads / popups / modals）、clipboard | 分别调用 a[download]、window.open、print、clipboard.writeText | 记录结论 | 主路径固定为 files.download；复制改为只读输入框 | 0 |
| 4 | pptxgenjs 在无 unsafe-eval 时能否运行、动态 chunk 能否加载、canvas toDataURL 是否可用 | 在 draft 中导出一份带表格、图表、备注的 deck | 成功，无 CSP 报错 | 改单文件打包；替换 polyfill；不用 canvas | 0 |
| 5 | share 快照：外链 nav.js 能否执行，无痕窗口能否打开，复用 pub_id 时 URL 是否不变（P1，可延到第 4 天） | 发布 1 次，再重新发布 1 次 | 未登录能翻页，URL 不变 | JS 失效时退化为纵向滚动 | 0 |
| 6 | 运行时 fetch 自身 bundle 文件 | `fetch('./nav.js')` | 记录结论（预期失败） | 继续用 `?raw` | 0 |
| 7 | storage 单值阈值、并发上限 | 分别写 60KB、256KB；并发 20 次 get | 记录 `value_too_large` 和 `rate_limited` 的阈值 | 退化为分键；队列 ≤3 | 0 |
| 8 | `--mock-llm` 能否回放 llm.stream 的帧 | 本地编写 events 形式的 fixture | 能逐帧回放 | 用 App 内 replay（主方案） | 0 |
| 8b | RpcStream 有无补帧或恢复机制；静默断开后的行为 | 阅读 SDK 源码 `/static/anna-apps/_sdk/latest/index.js`；在 #10 中观察 | 记录结论 | C2 改为分批 `llm.complete` | 0 |
| 9 | 窗口绿灯全屏与 fullscreen 的 allowsFeature（P1） | 调用 requestFullscreen | 记录结论 | 窗口内伪全屏 | 0 |
| 10 | 新账号默认模型、单价、effective maxTokens、thinking.reason、截断终帧格式、首帧延迟和 token/秒 | 1 次小 complete（maxTokens 50）+ 1 次约 3k 输出的 stream（故意截断） | 拿到单价、速度和帧格式，回填 estimate.ts 和第 2.3 节指标 | 推理模型时放大 maxTokens | ≤10 |
| 11 | 对象流解析的稳定性（默认模型 + 1 个兼容模型） | 评测集各跑 1 次（计入调优预算） | 解析成功率 ≥95%（含修复） | 收紧 schema | 计入调优 |
| 12 | #mention：app_id、open_app_view、entryPayload/entry_payload、payload 大小（P1，第 4 天） | 在 staging 聊天中测 create/edit；payload 用 2k 字 | 收到 entry_payload 事件 | 降级为"打开窗口后粘贴"的引导 | 计入 P1 |
| 13 | APPROVED 但未 release 时，第二个账号能否直接查找安装；release 后能否看到新版本 | 审核通过后用第二个账号测 | 能装、能用 | 见 13.5 | 0 |
| 14 | 推理模型下 C1 的最小可用 maxTokens | 结合 #10 的结果 | 记录 | 改走 stream | 0 |

**门槛**：#1–#4 都有结论之前，不写依赖下载链路的 UI。第 1 天累计 ≤15 CU。

---

## 11. 里程碑与验收

| 时间 | 工作 | 验收标准 |
|---|---|---|
| **第 0 天（半天）** | 注册并验证邮箱（拿到 1000 CU）；在 Console 激活 Verified Developer；`anna-app account set-handle`；`anna-app login`；搭 Vite + Preact 骨架（SDK 设为 external）；写 manifest、app.json；**确定名称和 slug**；`apps push --no-install-local` 推一个 hello draft（含 debug view），在浏览器中确认后再安装；公开 GitHub 仓库并配置 `.gitignore`（覆盖 `.anna/`、凭据、原始录制） | `validate --strict` 通过；draft 能打开；SDK 已连接；`llm.catalog` 返回余额；记下 app_id |
| **第 1 天** | 上午：完成 spike #1–#4、#6–#8b、#10、#14。下午：types/schema/normalizer、objectScanner、材料切片与表格识别、数字抽取与三档校验（含排除规则）、dataRef、cellToNumber，全部配 vitest | `docs/spike.md` 完成，下载主路径和 CSP 写法定下来；单测全绿；累计 ≤15 CU |
| **第 2 天** | 6 个 layout、2 套主题、fit.ts；HTML 舞台和缩略图（**以 1092×614 为基线**）；pptxgenjs 导出接上下载链路；storage repo（含级联删除、migrate）；内置示例 deck；LlmAdapter + replay，用 spike fixture 打通 C1/C2 的管线 | 示例 deck 走通"渲染 → 导出 → 下载"；PPTX 在 PowerPoint(Mac) 和 WPS 中可编辑、不缺字；12 张截图无溢出，两种尺寸都覆盖；0 CU |
| **第 3 天** | 上午：提示词、三步 UI、属性面板编辑器、C4 与快照、额度面板、可访问性基线。**中午门槛**：draft 上跑通"示例 deck + 材料 → 故事线 → 成稿 → 下载"。下午：评测集调优（按档位决定轮次）并录制 fixture；用 release 构建 push；按 12.4 清单完成真实测试；**18:00 前** cut 0.1.0 并 submit-review | 解析成功率 ≥95%；dataRef 图表数字与原表 100% 一致；确认后首页 ≤30 秒出现；商店文案只写已实现功能；累计在当天计划内（轻量档 ≤90 / 中高档 ≤170）。**中午门槛没过：下午只修主线，第 4 天上午提审** |
| **第 4 天** | 在 working draft 上开发 P1-1 分享、P1-2 #mention create、P1-3 演示模式（不影响已 pin 的审核版本）；用 `apps status` 轮询审核状态，必要时通过平台渠道联系管理员 | 分享链接在无痕窗口能翻页；刷新窗口不会重复执行 autostart；累计在计划内 |
| **第 5 天** | P1-4 到 P1-9（按序，可以随时停）；错误态打磨；README、PRIVACY.md、`docs/test-report.md`；cut 0.2.0；按 13.3 的分支决定是否 release | 如果已 APPROVED：0.1.0 已 release，0.2.0 已 release 或处于 release review；累计在计划内 |
| **第 6 天（缓冲）** | 处理审核反馈；Keynote 和 LibreOffice 比对；有余量时做 P2；第二个账号**重新安装最终版本**并完整走一遍；gitleaks 扫描；核对交付物 | test-report 填完；README 中的成本表来自实测；提交 App name 和 slug |

---

## 12. 测试与质量保证

### 12.1 单元测试（vitest，0 CU）
- **objectScanner**：把录制的真实帧按随机长度切片后喂入；覆盖美化多行输出、对象之间夹杂解释文字、围栏、半个对象被截断、超过 48KB。
- **normalize / convert**：截断、裁剪、未知版式降级、table 内联拦截、版式互转。
- **verify**：排除规则（年份、季度、序号、日期）、中文数词归一、万/亿互认、derived 容差、解析器拒绝非法表达式；30 条虚构周报样本，误报率 ≤5%。
- **dataref / cellToNumber**：精确与模糊列名匹配、`1,200万`、`12.5%`、`-`/`N/A`、单位混用、饼图负数。
- **material/table**：Excel TSV、Markdown 表、空格对齐表、合并单元格残留。
- **layout**：Box 快照；px → in → pt 换算。
- **store**：在 8k token 材料加 12 页 deck 下，每个 value <56KB；超出时正确退化为分键；migrate 能读旧数据，遇到未知 layout 时降级。

### 12.2 集成与回放
- LlmAdapter 注入 replay，跑完整三步流程，断言调用序列和最终 deck。
- fixture 覆盖：故事线、整份流、截断加续写、坏对象、`event:error`、contentFilter、429。
- 本地 `--mock-llm` 覆盖 UI 的 0 CU 路径；存储和下载只在线上 draft 测（见 9.1 第 3 条）。
- Playwright：6 版式 × 2 主题 × 2 尺寸截图，外加极端长文本；用 axe 做可访问性扫描。

### 12.3 PPTX 质量
- 用 python-pptx 回读：页数、每页备注非空、图表是原生 chart、表格是原生 table、字体字段含 ea、图表带 altText。
- 提审前手动打开 PowerPoint(Mac) 和 WPS 验证；Keynote 和 LibreOffice 渲染比对放在缓冲日，用来校准系数 k。

### 12.4 staging 真实测试清单（每次提审或 release 前；结果写入 `docs/test-report.md`）
每项记录版本号、账号（主账号或第二账号）、浏览器、结果、quotaConsumed、截图或录屏链接。
1. 从安装开始，打开示例 deck（0 CU），编辑并导出，下载的 PPTX 能打开。
2. 贴示例材料 → 故事线 → 8 页成稿 → 图表数字与原表一致 → 单页重写 → 快照回退 → 导出。
3. 只给主题 → 跳过追问 → 有定性内容，没有编造数字，只在具体数字处标"[待补充]"。
4. 取消生成，或模拟中断 → 已完成的页保留 → 经二次确认后续写。
5. 刷新窗口 → deck 恢复，不触发任何计费调用。
6. 删除 deck → storage 和 files 都被清理。
7. 在 Chrome 和 Safari 下各下载一次（含中文文件名）；在 1092×614 视口下走完三步。
8. （0.2.0）#mention create/edit；分享链接在无痕窗口能打开，撤销后链接失效。

---

## 13. 发布与交付

### 13.1 账号与草稿
1. 注册 staging 账号并验证邮箱 → 在 Developer Console 激活 Verified Developer → `anna-app account set-handle`。
2. `anna-app validate --strict` → `anna-app apps push`，生成 working draft。第一次 push 带 `--no-install-local`，确认名称后再安装。DRAFT 只有开发者本人可见。

### 13.2 提审（0.1.0）
- **提审检查清单**：
  - 用 `build:release` 构建，不含 debug view 和 mock 入口；
  - manifest 中没有 `host_api.share`、addendum、browser_permissions（这些是 0.2.0 的内容）；
  - Listing 只描述 0.1.0 已实现的功能；
  - 12.4 中的第 1–7 项已通过并记录。
- `anna-app apps cut 0.1.0` → `anna-app apps submit-review`。提交时会跑 release precheck，失败会直接返回 400。

### 13.3 发布状态机与分支（依据 `apps__app-publish.md`、`apps__app-versioning.md`、`reference__verified-developer.md`）
| 当前状态 | 动作 |
|---|---|
| PENDING_REVIEW（审核中） | 继续在 working draft 上开发 0.2.0。**默认不切换审核候选**，因为再次 submit-review 会把审核对象重新 pin 到最新版本，并重跑 precheck。只有 0.1.0 存在阻断性 bug 时，才 cut 0.1.1 并切换候选。每天用 `apps status` 轮询；文档写明没有 SLA，也不发邮件通知 |
| APPROVED（管理员用 publish:false 批准） | 此时已经可以通过直接查找安装，但还进不了商店。**立即执行 `anna-app apps release 0.1.0`**，状态变为 PUBLISHED，用 `apps status` 确认 |
| PUBLISHED（或管理员用 publish:true 批准） | 0.2.0 走 `apps cut 0.2.0` → 在 working draft 上自测 → `anna-app apps release 0.2.0`，**不需要再次 submit-review**（submit 只接受 DRAFT/REJECTED/PENDING_REVIEW 状态）。如果部署开启了 release review，版本会显示 `in release review`，期间 0.1.0 继续服务，README 写明这一点。**Listing 等 0.2.0 上线后再更新**分享和 #mention 的文案 |
| REJECTED | 按审核意见修改 → cut 0.1.x → 重新 submit-review |

- **已安装用户不会自动升级**：auto_update 只是一个存储下来的偏好，没有后台任务推送更新。README 和交付说明要写明"已安装 0.1.0 的用户需要重新安装或更新，才能用到 0.2.0"。第二个账号的验收在最终版本 release 之后重装进行。
- **回滚**：平台没有内置回滚。每次 cut 都打 git tag；需要回滚时，从上一个 tag cut 一个更高的 SemVer（如 0.2.1）再 release。数据兼容由 7.7 的 migrate 和"新字段可选"保证。

### 13.4 商店素材（app.json / Listing）
- name：汇报成稿 Brief2Deck；category：`productivity`。
- tagline（≤160 字符），0.1.0 版："贴材料，出可信的汇报 PPT：数字可追溯到原文，原生 PPTX 可直接编辑，自带讲稿备注"。
- description：
  - 如实列出已实现的功能；
  - 额度说明："导出 0 CU；每份 deck 在平台默认模型 <model> 上实测约 x CU，模型越贵越高"；
  - 数据说明："材料只发送给平台 LLM 处理，deck 保存在你自己的 Anna 存储空间，分享需要你主动确认，并可随时撤销"。
- 不写具体秒数，不点名竞品。
- screenshots：最多 6 个 URL，放在仓库 `docs/screenshots/` 下，用 raw.githubusercontent 链接，全部截自真实 draft。logo 通过 Console 上传。
- privacy_url：指向仓库中的 `PRIVACY.md`。
- 只声明 desktop。演示功能是否宣传，以 cut 时是否已经实现为准。

### 13.5 "他人可用"验收与兜底
- APPROVED 后就可以直接查找安装；release 之后进入商店。第二个账号要完整走一遍 12.4，花的是该账号自己的额度。
- **截止时仍未审核通过的兜底**（原方案中的"draft 演示路径"不成立，因为 DRAFT 只有本人可见）：
  - 第 3 天必须提交；之后每天轮询，并通过平台渠道联系管理员，请求处理，必要时请其直接用 publish:true 批准；
  - 交付时附上：审核状态截图、`docs/test-report.md`、端到端录屏、仓库地址，并主动说明情况。

### 13.6 GitHub 仓库与 README
README 包含：
- 产品定位、截图和 GIF；
- 架构图和关键取舍（为什么做原生 PPTX、为什么不用 Executa 和 agent）；
- spike 结论表；
- **实测成本表**：注明测量时的 model 名、开发期总消耗；
- 本地开发方式：mock、replay、`dev:real`、`dev:aps` 的区别；
- 已知限制：PDF、mobile、母版；已安装用户需重新安装才能升级；
- 链接到 `docs/test-report.md` 和录屏。

fixture 只用虚构材料，提交前用脚本扫描邮箱、手机号和姓名。仓库公开前运行 gitleaks，确认 `.anna/`、PAT 等凭据都在 `.gitignore` 中。

### 13.7 最终交付物
- GitHub 仓库地址；
- App name「汇报成稿 Brief2Deck」；
- slug `brief2deck`（或第 0 天确定的备选）；
- 审核和发布状态说明。

---

## 14. 风险与应对

| 风险 | 概率 / 影响 | 应对 |
|---|---|---|
| 截止时审核仍未通过 | 中 / 高 | 第 3 天就提交最小集合；每天轮询并联系管理员；按 13.5 准备证据包 |
| 审核通过后漏做 release，或升级不可见 | 中 / 高 | 按 13.3 的状态机执行；APPROVED 后立即 release；README 写明需重新安装；第二个账号在最终版本上重装验收 |
| 新版本线上故障 | 低 / 高 | 每次 cut 打 tag；用更高的 SemVer 回滚；migrate 加"新字段可选" |
| PUT 被 CSP 拦截 | 中 / 高 | spike #1 依次试显式 host、`https:`；最终兜底 upload.inline 加只读链接框 |
| pptxgenjs 动态 chunk 或 CSP 不兼容 | 低 / 高 | 第 1 天线上实测；改单文件打包；替换 polyfill |
| 默认模型输出格式不稳定 | 中 / 高 | 括号深度扫描、jsonrepair、逐页降级加按需重试；schema 尽量精简；在两个模型上测 |
| 推送通道静默断开导致重复扣费 | 中 / 中 | 长超时（150 / 120 秒）；不自动续写；二次确认加余额对账；备选分批 complete |
| 默认模型偏贵，单份 deck 超预期 | 中 / 中 | 第 1 天判定档位并切换对应计划；默认 8 页、讲稿 80 字；超过 5 CU 时按 9.3 依次收紧；文案不承诺固定数字 |
| 推理模型吃光 maxTokens 导致空输出 | 中 / 中 | 首次 C1 用 2000；缓存 thinking.reason；之后放大到 1.8 倍并改走 stream |
| 数字校验误报，用户不再信任 | 中 / 中 | 排除规则加中文数词归一；推算结果显示"请核对口径"；误报率 ≤5% 的单测 |
| dataRef 列名错配或单元格解析错误导致图表画错 | 低 / 高 | 按列名引用；按 cellToNumber 规则，失败就降级、不做猜测；面板显示"数据来自 T2·列[同比]" |
| 范围蔓延 | 中 / 高 | 0.1.0 最小集合；第 3 天中午设硬门槛；P1 按序做，随时可停 |
| 只给主题时第一印象差 | 中 / 中 | 允许定性内容；示例材料放在最显眼处；P1 提供可选的联网补资料 |
| #mention 链路不可控、成本高 | 中 / 低 | 放在 P1；材料 ≤2000 字并标记为"转述"；nonce 去重；独立窗口保持完整可用 |
| PPTX 在 WPS 或 Keynote 中溢出 | 中 / 中 | 显式字号乘系数 k；PowerPoint 和 WPS 必测，Keynote 放缓冲日 |
| 小屏下布局挤压 | 中 / 中 | 第 2 天起以 1092×614 为基线；右栏收进抽屉 |
| storage 超出单值上限或撞上限流 | 低 / 中 | 整份 deck 单键加大小检查后退化分键；在途 ≤3 |
| share 配额 | 低 / 低 | 复用 pub_id；deck 未改动时直接返回已有链接；显示剩余次数；可撤销 |
| 评审余额为零 | 低 / 中 | 0 CU 示例 deck；余额预检加提示 |

---

## 15. 待确认的决策

1. **产品名和 slug**：「汇报成稿 Brief2Deck / `brief2deck`」，还是「简报工坊 DeckSmith / `decksmith-ppt`」？要在第一次安装前定下来。
2. **0.1.0 的范围裁剪**：舞台内联编辑、手动撤销/重做、拖拽排序、演示模式、cards/section 版式、暖纸主题、时长换页数，全部推迟到 0.2.0。是否接受？
3. **#mention 和分享放进 0.2.0**：首审更稳，代价是第一个通过的版本里没有平台原生入口。是否接受？
4. **材料上限**：P0 定为 8k token（约 6000–8000 个中文字），超出提示删减；更长的材料等 P2 的摘录功能。是否够用？
5. **联网补资料**：P1 默认关闭，单次可能高达约 14 CU。是保留，还是直接砍掉？
6. **第二个测试账号**：需要另一个邮箱注册，用于"他人可用"验收。
7. **主视觉**：默认用商务蓝，商店首图用墨韵（建议）。
8. **开发额度**：轻量档计划 ≤265、中高档计划 ≤355，400 CU 停止非必要调用，硬上限 450。是否要再压低？压低后要减少调优轮次和冒烟次数。
9. **审核迟迟不过时联系管理员**：是否同意由你通过平台渠道联系管理员？

---

## 16. 附录：审查意见处理记录

**审查 A**

| # | 级别 | 意见摘要 | 处理 |
|---|---|---|---|
| A1 | blocker | 审核通过后漏了 `apps release`；APPROVED 后不能再 submit-review；已安装用户不会自动升级；审核中再次提交会切换候选 | **采纳。** 已核对 `apps__app-publish.md`：submit 只接受 DRAFT/REJECTED/PENDING_REVIEW；publish:false 批准后停在 APPROVED；CLI 有 `apps release`。也核对了 `apps__app-versioning.md`（没有自动升级任务）和 `reference__verified-developer.md`（release review）。改法：13.3 写成分支状态机；13.5 改为第二个账号在最终版本上重装验收；README 写明需重新安装 |
| A2 | major | "draft 演示路径"兜底无效，审核没有 SLA | **采纳。** 文档写明"DRAFT: Not visible to anyone but you"。删掉该兜底，改为第 3 天提审，加上轮询、联系管理员和证据包（13.5）。最小集合见 4.1 |
| A3 | major | 60 秒判定断流不安全，可能重复扣费 | **采纳。** 已核对 §3.4（排队最长 120 秒，静默期间照常计费）。改为首帧 150 秒、帧间 120 秒，超时后继续监听；只有 error 帧或用户主动停止才算中断；续写需二次确认并对账余额；新增 spike #8b，备选分批 complete（8.4） |
| A4 | major | 按换行切 JSONL 太脆弱 | **采纳。** 改为括号深度扫描的 objectScanner，fixture 覆盖美化输出和对象间杂质（8.4、12.1）。"试 responseFormat"未采纳：App 侧 `llm.complete/stream` 的签名里没有这个参数，不依赖它（8.3） |
| A5 | major | P0 范围过大 | **采纳。** 0.1.0 去掉舞台内联编辑、撤销/重做、拖拽、学习单价、全屏演示；版式 6 种、主题 2 套；提审前只测 PowerPoint 和 WPS；第 3 天设中午硬门槛（4.1、11） |
| A6 | major | CU 估算前后不一致，偏乐观 | **采纳。** 8.1 给出统一公式和两档单价，8.2、9.2、9.3 和摘要都由公式推出（中高档 8 页 11–25 CU）。文案不承诺固定数字。默认 8 页、讲稿 80 字、few-shot 1 页 |
| A7 | major | 开发账号切换便宜模型会偏离评审环境 | **采纳。** 开发账号保持出厂默认，第二个模型只做兼容冒烟，ledger 记录 model（9.1 第 4 条，spike #10） |
| A8 | major | 只给主题时第一印象差，建议前移联网补资料 | **部分采纳。** 已核对 llms-full.txt 15680–15706 行：web.search 走 tavily→ddgs 降级链，tavily basic 约 13.8 CU，ddgs 下限 0.5 CU。一次搜索可能超过整份轻量档 deck 的成本，与额度评分冲突，所以不放 P0。改为：P0 允许定性内容，"[待补充]"只用于具体数字并低调显示，示例材料放在最显眼处；联网补资料前移到 P1，默认关闭，明确标价（4.2 P1-8） |
| A9 | major | #mention 传 6000 字的成本和可靠性被低估 | **采纳。** 材料上限降到 2000 字，标记为"来自聊天转述"并提示粘贴原文；联调预算调到 50 CU，先用 2k 字测（5.4、8.6、9.2） |
| A10 | major | 时延承诺不现实 | **采纳。** 删掉"半分钟出齐""约 10 秒"等说法；验收改为"确认后首页 ≤30 秒"，全部出齐的时间以实测为准；对外文案不写秒数（2.3、11、13.4） |
| A11 | minor | canvas 光栅化图标会被跨源资源污染 | **采纳。** 0.1.0 不用图标，只用原生形状；0.2.0 用 SVG 字符串生成 Blob URL；spike #4 验证 toDataURL |
| A12 | minor | update_app_view 的论据有误 | **采纳。** 已核对 live-bridge 示例：它确实演示了 `{patch}` 推送，与 windows 文档的说法矛盾。理由改为"需要 window_uuid、作用域不可控、文档与示例不一致"（4.4） |
| A13 | minor | 兜底 C 依赖剪贴板和弹窗；upload.inline 参数名不一致 | **采纳。** 最后一级改为已全选的只读输入框；spike #2 测两种参数写法；文件名清洗；文案改为"浏览器开始下载"（7.6） |
| A14 | minor | 本地 harness 与线上存储差异大 | **采纳。** 本地只测 UI 和解析，存储与下载在线上 draft 测；`dev:aps` 强制短路到 replay（9.1 第 3 条） |
| A15 | minor | 存储设计过度工程化 | **采纳。** 改为整份 deck 单键加材料键加快照键，超过 56KB 再退化为分键；不再需要整份快照（7.7） |
| A16 | minor | 截图需要 URL 托管，缺 privacy_url | **采纳。** 截图用 raw.githubusercontent 链接，加 PRIVACY.md，第 0 天公开仓库（13.4、11） |
| A17 | minor | 数字校验误报多，derived 给人虚假的可信感 | **采纳。** 加排除规则和中文数词归一；推算结果显示"请核对口径"、不显示 ✓；误报率 ≤5% 的单测（7.4、12.1） |
| A18 | minor | slug 可以 rename-slug，但 push 会自动安装 | **采纳。** 第一次 push 用 `--no-install-local`（0、11、13.1） |
| A19 | minor | screen-wake-lock、fullscreen 是多余权限 | **采纳。** 0.1.0 不声明任何 browser_permissions；演示用伪全屏加绿灯提示，fullscreen 视 spike #9 结果再定（7.9） |
| A20 | minor | 没有图片，视觉吃亏 | **采纳。** 封面/章节配图前移到 P1-7，默认关闭；依赖 spike #1 放行 R2 的 connect-src（4.2、7.9） |
| A21 | minor | 竞品断言没有来源 | **采纳。** 改为中性表述；README 只写自测结论；商店文案不点名竞品（1.1、1.3、6、13.4） |
| A22 | minor | 正文数字多，图表难得出现 | **采纳。** P1-5 增加 0 CU 的"正文数字成表"；stats 可以引用能命中原文的正文数字（4.2、7.4） |
| A23 | minor | 推理模型的处理是事后补救，8000 上限没有依据 | **采纳。** 首次 C1 用 2000；缓存 thinking.reason；C2 上限改为 min(16000, 1.8×基准)，C1 放大后改走 stream（8.1） |
| A24 | minor | 小屏适配排得太晚 | **采纳。** 第 2 天起以 1092×614 为基线，写进 P0 #17 和截图矩阵（5.1、7.5、11） |
| A25 | minor | 分享页打印 PDF 不可行 | **采纳。** 从 P2 删除，移入"明确不做"（4.4） |

**审查 B**

| # | 级别 | 意见摘要 | 处理 |
|---|---|---|---|
| B1 | blocker | 摘要说分享是 P0，正文说 P1，提审文案有风险 | **采纳。** 摘要、定位、核心体验都标明分享属于 0.2.0；13.2 检查清单要求 0.1.0 的 manifest 和 Listing 不含分享与 #mention |
| B2 | blocker | 发布流程与文档不符，缺少未审核时的兜底 | **采纳**，与 A1、A2 合并处理（13.3、13.5、14） |
| B3 | major | 没有回滚和数据兼容预案 | **采纳。** 已核对 versioning 文档中的 Rollback 一节：用 git tag 加更高 SemVer 回滚；repo 读取时 migrate，未知 layout 降级，新字段可选（7.7、13.3、14） |
| B4 | major | 止损线与里程碑矛盾；调优预算只在轻量档成立 | **采纳。** 两档预算加按天累计计划，超过当日计划 120% 即冻结；第 1 天判定档位（9.1、9.2）；摘要不再写"≤10 CU" |
| B5 | major | 线框 CU 数字与调用表不一致 | **采纳。** 线框一律改为由 estimate.ts 计算的"≈x–y CU"占位；1.2 节单页重写改为 0.2–3.6 CU（5.2、1.2） |
| B6 | major | 自动扣费与"用户确认"原则矛盾 | **采纳。** 额度不足和坏页都改为用户点击触发；"自动修复坏页"作为偏好，默认关闭；只保留截断后续写一次，并计入确认前的预估（3、5.3、8.4、8.5） |
| B7 | major | 缺少故事线逐页条目的类型 | **采纳。** 新增 OutlineItem，storyline 增加 items/confirmedAt，Slide 与 OutlineItem 同 id，并写明降级规则（7.4） |
| B8 | major | table 内联数字绕过 dataRef；rows 用下标；单元格解析未定义 | **采纳。** 内联只允许由本地转换或用户编辑产生（inlineOrigin）；rows 改为 categories；新增 cellToNumber 规则和对应单测（7.4、12.1） |
| B9 | major | 完全没写可访问性 | **采纳。** 新增原则 7、P0 #16、主题对比度校验、图表 altText、axe 扫描（3、4.1、7.5、6.1、12.2） |
| B10 | major | 隐私和删除闭环不完整 | **采纳。** P0 增加级联删除；分享可撤销；description 写数据说明，加 PRIVACY.md；评测集用虚构材料并做扫描（4.1、5.2、7.7、13.4、13.6） |
| B11 | major | 小屏适配排在提审之后 | **采纳**，与 A24 合并（P0 #17、第 2–3 天验收） |
| B12 | major | 第 2–3 天工作量过大 | **采纳**，与 A5 合并：给出最小可提审集合，第 3 天中午门槛未过就顺延半天（4.1、11） |
| B13 | major | 12000 字材料与 8k token 输入假设矛盾 | **采纳方案 (a)**：上限按 token 估算设为 8k，超出标红并禁用生成；P2 再做长材料摘录；同步更新 7.7 和 15.4 |
| B14 | minor | 快照保留数量说法不一致，整份快照触发点不清 | **采纳。** 只保留单页快照（10 个）；"重新成稿"另存为新 deck，取消整份快照（4.1 #11、7.7） |
| B15 | minor | 推理模型 ×1.8 违反"超过 1500 走 stream"，上限过低 | **采纳**，与 A23 合并（8.1） |
| B16 | minor | 速度承诺与流水线不符 | **采纳**，与 A10 合并 |
| B17 | minor | `?debug=1` 在线上不可行，生产构建可能包含调试入口 | **采纳。** 改为由构建变量控制的独立 debug view，只在 draft 中出现；提审检查清单加入对应条目（7.2、13.2） |
| B18 | minor | screen-wake-lock 多余，clipboard 未验证 | **采纳。** 删除该权限；复制改为只读输入框，spike #3 验证 clipboard |
| B19 | minor | 状态表缺少若干错误态 | **采纳。** 补上连接中断、if_match 冲突、存储配额、share 配额、自动降级提示（5.3） |
| B20 | minor | 没有真实测试的证据形式；没提仓库安全 | **采纳。** 新增 `docs/test-report.md`、录屏、gitleaks、`.gitignore`（12.4、13.6） |
| B21 | minor | 演示功能的优先级说法不一致 | **采纳。** 演示统一放在 0.2.0（P1-3）；是否宣传以 cut 时是否已实现为准（6、13.4） |
