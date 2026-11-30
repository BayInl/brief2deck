# AI 做 PPT：市场与用户研究报告（2026-11）

> 资料说明：下面的结论来自 2025–2026 年的公开资料，包括官方博客、第三方评测、Reddit/知乎/什么值得买，以及艾瑞的调研。很多"评测"文章是竞品自己写的，带有营销立场，所以只把它们当作"吐槽点是否反复出现"的证据，具体数字一律不直接引用为事实。

---

## 1. 主流产品：核心流程与输出形式

几乎所有产品的流程都一样：**输入（主题、文档、链接）→ 大纲（可改）→ 选模板或风格 → 整套生成 → 在线编辑 → 导出或分享**。真正拉开差距的地方只有三个：**内容从哪来**、**用什么渲染**、**最后交付什么**。

| 产品 | 输入 | 渲染与输出形式 | 强项 | 被反复吐槽的点 |
|---|---|---|---|---|
| **Gamma**（2025-11 年化收入 1 亿美元，7000 万用户，约 50 人团队） | 主题、粘贴文本、导入文档 | 网页"卡片"流式布局；分享链接为主；可导出 PDF/PPTX/PNG，免费版有水印；400 积分用完不补 | 速度快、视觉现代，Reddit 上被推荐得最多 | **导出 PPTX 后错位**：字体被替换、尺寸不对、复杂布局被压成图片。有测评称 25 份里 19 份要手动修。有用户说"导出有点怪，但直接发链接就行" |
| **Beautiful.ai** | 提示词、Smart Slides | 自有编辑器，可导出 PPTX | 自动排版规则强，品牌统一 | 没有免费版；模板死板、难自定义；Trustpilot 只有 2.9 分（集中在扣费和退款） |
| **Tome** | — | 网页叙事式 | 曾是品类开创者，约 2500 万用户 | **2025-04-30 停掉了演示文稿产品**，团队转做 AI CRM（Lightfield），没导出的 deck 全部删除。说明"横向做 C 端幻灯片工具"很难变成生意 |
| **Canva Magic Design** | 短提示词（约 100 字符） | Canva 画布；PDF/PPTX/视频/链接 | 模板和素材海量，协作方便 | AI 生成的内容浅，基本要重写；PPTX 导出会跑版；Brand Kit 只自动套用颜色 |
| **Copilot in PowerPoint** | 提示词、Word 文件 | 原生 PPTX | 就在 Office 里，原生可编辑 | "像安全的微软模板草稿"；有案例称会无视公司母版，"文字压图表、logo 跑位"；某银行部署后 6 周采用率只有 8%；订阅贵 |
| **Google Slides + Gemini** | Canvas 模式下输入提示词或上传文档 | 导出到 Google Slides 或 PDF；有"Beautify this slide"单页美化（Nano Banana Pro） | 免费、可编辑、按单页美化 | 风格朴素，"clean, non-flashy" |
| **Kimi PPT / Kimi Slides** | 主题、Word/PDF/Excel、链接，也可上传自有 PPTX 模板 | PPTX/PDF/图片；2025-12 推出 Agentic Slides（K2 + Nano Banana Pro），图表是原生可编辑对象 | 基础功能免费，内容逻辑强，长上下文 | 早期版本被说"草稿感、模板同质化"；新版只能改文字，图标和图片锁死 |
| **AiPPT.cn / ChatPPT / 讯飞智文 / WPS AI / 百度文库** | 主题、Word、公众号文章链接（中文生态特有） | PPTX/PDF/图片，大多能编辑 | 中文模板几万到十几万套；文档转 PPT 对国内用户很顺手 | 知乎横评的结论：**设计出身的产品"好看但内容差"，大模型出身的产品"内容好但不好看"**；积分制和次数限制，免费版带水印 |
| **Genspark / Manus**（Agent 类） | 一句话，先自主调研再出稿 | Genspark 先 HTML 再转 PPTX（官方承认复杂图表会变成图片，导出要付费）；**Manus 在 2026-07 改为直接生成原生 .pptx**（图表可编辑） | 调研深、数据实，能在对话里逐页修改 | 积分消耗大（一份 deck 约 300 积分）；Genspark 导出的 PPTX 有偏色、偏位 |
| **Napkin** | 一段文字 | 生成单张信息图，导出 SVG/PNG/PDF/PPTX | "文字转图示"特别快 | 不做整套 deck；视觉风格重复 |
| **SlidesGPT / Presentations.AI** | 提示词 | PPTX / Google Slides | 便宜、快 | Manus 评测说 SlidesGPT "改的工夫比重做还多"；内容没有调研支撑 |

**规律**：行业正在从"先网页渲染再转换"走向"原生 PPTX"（Manus、Kimi 都改了），因为导出的保真度已经成了用户的硬性验收标准（iSlide："评价工具只看一个硬指标——导出后能否正常编辑"）。

---

## 2. 用户痛点排序（综合出现频率和严重程度）

| 排名 | 痛点 | 频率 | 严重度 | 证据 |
|---|---|---|---|---|
| 1 | **内容空洞、有 AI 味**：每页一句口号，没有数据，"Leverage synergies"式的废话 | 极高 | 高（对外场合直接不能用） | Reddit 共识是"大多数工具只能出 first draft"；艾瑞调研里"逻辑混乱"占 48.4%；Copilot 只给主题会出"generic garbage" |
| 2 | **排版千篇一律、撞款** | 极高 | 中 | 模板同质化占 50.1%；"换个主题名就能给别人用" |
| 3 | **导出 PPTX 后错位、整页变图片、改不了** | 高（凡是要交 PPTX 的场景都会碰到） | **极高**（汇报前总要再改 2–3 轮） | Gamma、Canva、Genspark 都有；国内常说"网页里是样板间，导出成毛坯房" |
| 4 | **不能基于我的材料、我的模板**：编数据、无视公司母版 | 高 | 高 | Copilot 无视母版；学生答辩和职场汇报都必须用真实数据 |
| 5 | **改一页要整体重来，可控性差** | 中高 | 中 | 抖音上有教师吐槽"页序不能拖、像黑箱"；Gemini 和 ChatPPT 用"单页美化、改一页不影响其他页"当卖点 |
| 6 | **收费、额度、水印** | 高 | 中 | Gamma 积分不补；Genspark 免费版不能导出；国内普遍每天 3–5 次 |
| 7 | **中文字体缺失或被替换**（在 WPS 或公共电脑上打开） | 中（中文场景特有） | 中 | 微软问答社区有相关案例；外链字体加载不进来 |
| 8 | **配图不贴切、AI 图有明显 AI 痕迹** | 中 | 低到中 | Kimi、SlidesAI 评测都提到 |

---

## 3. 用户细分

艾瑞 2025 年的调研（N=1200）显示：用户主体是 18–35 岁、本科学历、一线和新一线城市的人群；48.3% 每周用好几次，25.3% 每天都用。

| 细分 | 典型场景（艾瑞场景占比） | 频率 | 质量 / 速度 / 可编辑性 | 现有方案满意度 |
|---|---|---|---|---|
| **职场汇报**（周报、述职、项目复盘） | 内部工作总结 72.5% | 高（每周到每月） | 内容要真实、逻辑要清楚；速度要求高；**必须能改**（领导会要求改） | 中低：数据靠编、模板和公司风格对不上 |
| **学生**（课程展示、答辩） | 课程/小组汇报 77.8%，学术答辩 67.9% | 高峰集中 | 要"不像 AI 做的"、结构规范；速度极高；价格敏感 | 中：免费额度不够用，内容空 |
| **教师课件** | 教学课件 81.4% | 极高 | 内容要准确，最好带互动；要能编辑 | 中：有幻觉，需要逐页人工审 |
| **创业路演** | 商业路演 42.1% | 低 | 叙事和视觉都要求极高，可编辑性也要 | 低：AI 只能出初稿 |
| **销售提案** | 商业提案 55.2% | 中 | 要和客户情况贴合；品牌要统一 | 中（Beautiful.ai、Gamma 链接带浏览分析） |
| **培训讲师** | 培训课件 58.4% | 中 | 结构化、要有讲稿 | 中 |
| **自媒体** | 知识卡片、图文 | 高 | 视觉优先，可编辑性不重要；输出常是图片或长图 | 中高 |

**建议主攻：①"基于我手头材料的职场汇报"，②"学生课程展示和答辩"可以复用同一条管线作为第二场景。** 理由：

1. **频率最高、痛点最集中**：痛点 1、3、4 在这两类人身上同时出现，而"基于材料"正好对着痛点 1 和 4 的根因（只给主题必然空洞）。
2. **最容易在笔试里演示价值**：评审可以随手贴一段周报或文档，马上看到"内容来自材料、没有编造、结构对路"。效果直观，不依赖主观审美。
3. **成本可控**：汇报和答辩以文字、结构、图表为主，不需要每页 AI 生图，CU 消耗低，符合笔试对额度的评价要求。
4. **和 Anna 的聊天语境天然契合**：用户的材料往往已经在聊天记录里（见第 4 节）。
5. 路演和销售对"设计惊艳"要求太高，几天的工期很难做到超过 Gamma 的水平，不建议主攻。

---

## 4. Anna 平台上的独特机会（相对独立网站型竞品）

1. **对话上下文就是素材**：用户在 Anna 里已经和 agent 聊过项目、贴过数据，`#app` 一提及，宿主就把 payload 传进 App（`open_app_view`）。别的产品要求"重新上传一遍材料"，这里是"把刚才聊的做成 PPT"。这一点直接针对痛点 1 和 4。
2. **对话式逐页修改**：宿主自动注入 `update_app_view`，用户在聊天里说"第 3 页加一个对比表""换成深色风格"，App 就局部更新，不用整套重做（痛点 5）。Gamma 要切到编辑器里操作。
3. **复用平台的 Agent 和工具**：`agent.session` 自带 `web_search`/`doc_read`，"先调研再成稿"不用自己接搜索服务，能做到 Manus 那样"有数据支撑"的效果。
4. **没有注册和付费门槛，额度透明**：计费走平台 CU，没有水印，也没有"导出才收费"的套路（痛点 6）。可以在 UI 上展示每一步的预计 CU，把额度控制做成卖点。
5. **一键生成分享链接**：`share.publish` 把 HTML 演示稿发布成公开长链接，直接拿去演示或发给同事。注意它不支持 pptx，所以 PPTX 走前端生成后下载或上传到 files。
6. **持久化和版本**：`storage` 和 `files` 可以保存 deck 的 JSON 和历史版本，"上周的周报改改再用"能成为高频复访理由。
7. **可组合**：别的 Anna App 或通用 agent 产出的报告、表格，可以通过 #mention 交给 PPT App 来"呈现"，PPT App 就成了平台上的"演示输出层"。

**平台限制和对应做法**：CSP 拦外链字体，中文字体要用系统字体栈并打包少量字体子集；iframe 沙箱里 PPTX 要靠打包进 bundle 的 JS 库（比如 pptxgenjs）在前端生成；图片生成 1K 要 16 CU，需要严格控制使用量（默认不生图，或用 GPT Image low，1 CU）。

---

## 5. 差异化设计原则（可直接落地）

1. **材料优先，主题兜底**：入口默认是"贴材料、引用聊天、给链接"；只给主题时先问 2–3 个关键问题（受众、时长、核心结论），绝不直接凭空生成。每页标注内容来自哪段材料，编出来的数据用占位标出，提醒用户补。
2. **先结论后页面**：用"一句话核心观点 → 3–5 个论点 → 证据"的金字塔结构生成大纲，每页标题写成观点句（"华东区下滑主因是渠道"），不用"市场概况"这种标题，从结构上去掉 AI 味。
3. **结构化中间表示，一份数据多种输出**：LLM 只输出 deck JSON（版式类型 + 内容槽位），不直接输出 HTML。同一份 JSON 渲染成网页演示，并导出**原生可编辑 PPTX**（文本框、表格、图表都是原生对象，不做整页截图）。这样从架构上避开"网页转 PPTX 崩坏"。
4. **有限而精致的版式库，不追求模板数量**：8–12 种语义版式（封面、要点、对比、时间线、数据图、引言、总结……）加 3–4 套主题 token。由 AI 选版式、程序负责排版，保证不溢出、风格一致。跟国内动辄"10 万模板"拼的是质量而不是数量。
5. **局部修改是一等公民**：单页重写、单页换版式、改一句话都只调一次小型 LLM，其他页不动；在聊天里通过 `update_app_view` 也能改。每次修改留版本，可以回退。
6. **额度透明、默认省钱**：先确认大纲再生成全文；图片按需生成、默认关闭，并标出价格；调用信息里返回的 `_meta.quotaConsumed` 实时展示。整份 deck 的目标消耗控制在个位数 CU（具体以实测为准）。
7. **中文排版正确**：中文字号和行高单独设置，避免标点出现在行首，中英文之间留空格；PPTX 用"微软雅黑 / PingFang / 思源黑体"作为回退字体，保证在 WPS 和公共电脑上打开也不缺字。
8. **从生成到上台一条龙**：自动生成每页讲稿（备注），提供全屏演示模式和分享链接，一次覆盖"生成 → 修改 → 演示 → 交付 PPTX 或链接"四个环节，不让用户在结尾处卡住。

---

## 参考来源
- Gamma 收入与融资：https://finance.yahoo.com/news/gamma-surpasses-100m-arr-raises-143000925.html ；https://www.arr.club/signal/gamma-arr-hits-100m
- Gamma 导出问题：https://www.slidegmm.ai/en/blog/gamma-export-powerpoint-quality-guide ；https://www.youtube.com/watch?v=RzVPX0U7o98 ；https://24slides.com/presentbetter/gamma-app-review ；https://www.reddit.com/r/ThinkingDeeplyAI/comments/1mcr3qk/
- Tome 停止演示产品：https://www.chatslide.ai/articles/tome-ai-shut-down-what-happened ；https://www.anygen.io/showcase/what-happened-to-tome-ai/index.html
- Beautiful.ai：https://presentations.ai/ja/blog/beautiful-ai-review ；https://www.getapp.com/collaboration-software/a/beautiful-ai
- Canva：https://deckpilot.app/reviews/canva ；https://livingslide.com/blog/canva-ai-presentation-review
- Copilot：https://octigen.com/blog/posts/2026-04-01-copilot-for-powerpoint-reasons-it-fails ；https://medium.com/@marybeth.hazeldine/the-7-deadly-powerpoint-copilot-mistakes-and-how-to-fix-them-2025-guide-5be914111f60 ；https://www.anygen.io/showcase/microsoft-copilot-for-powerpoint-review/index.html
- Gemini Slides：https://slidemodel.com/how-to-beautify-slides-in-google-slides ；https://noxi.ai/blog/noxi-vs-gemini
- Kimi：https://pptgo.cn/article/how-to-create-ppt-with-kimi ；https://www.beyond-the-ai.com/articles/kimi-slides-nanobanana ；https://www.getalai.com/blog/best-kimi-alternatives
- Manus / Genspark：https://manus.im/blog/manus-ppt-slides ；https://noxi.ai/blog/genspark-vs-gamma ；https://www.htmlslides.ai/blog/genspark-review ；https://manus.im/blog/best-ai-presentation-makers
- 国内产品横评：https://zhuanlan.zhihu.com/p/715157730 ；https://www.tixiaolu.com/posts/ai-ppt-free ；https://post.smzdm.com/p/a5rne5l8 ；https://www.pptwiki.com/xfy.html
- 痛点：https://www.islide.cc/blog/780 ；https://post.smzdm.com/p/arzg50vg ；https://cognitivefuture.ai/ai-presentation-maker-reddit ；https://old.reddit.com/r/powerpoint/comments/1gi4um4/ ；https://www.2dogppt.com/blog/ai-ppt-export-editable-pptx ；https://learn.microsoft.com/zh-cn/answers/questions/5393401/ppt-wps
- 用户细分数据：艾瑞《2025 年中国智能 PPT 市场发展洞察报告》https://pdf.dfcfw.com/pdf/H3_AP202507241714690338_1.pdf ；https://www.hanghangsou.com/%E6%8A%A5%E5%91%8A/17584.html
- Napkin：https://www.techraisal.com/blog/napkin-ai-review
