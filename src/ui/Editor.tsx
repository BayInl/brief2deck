// Screen ③: streaming generation, preview with proof view, editing, AI rewrite, PPTX download.
import { useMemo, useState } from "preact/hooks";
import type * as preact from "preact";
import type { BriefParams, Deck, LayoutId, Material, Slide, ThemeId } from "../deck/types";
import { SlideView } from "../render/SlideView";
import { THEMES } from "../render/theme";
import { domMeasurer } from "../render/measure-dom";
import { summarise } from "../deck/verify";
import { availableLayouts, convertLayout } from "../deck/convert";
import { estimateRewrite } from "../ai/pipeline";
import { applyFix, estimateFactcheck, type FactIssue } from "../ai/factcheck";
import { fmtRange, quality } from "../ai/models";
import { buildDeck } from "./build";
import { deliverPptx, type DeliverStage } from "../export/deliver";
import { SlideEditor } from "./SlideEditor";
import { Icon } from "./icons";
import { isOffline } from "./services";
import { call } from "../sdk/anna";

const LAYOUT_NAME: Record<string, string> = { cover: "封面", bullets: "要点", chart: "图表", stats: "数据卡", compare: "对比", table: "表格" };
const QUICK = ["更简洁", "观点更鲜明", "换成对比", "口语化讲稿"];

export interface EditorProps {
  deck: Deck;
  material: Material;
  brief: BriefParams;
  /** ready[i] = slide i has been generated (all true when not generating). */
  ready: boolean[];
  generating: boolean;
  partial: { index: number; text: string } | null;
  sample?: boolean;
  error: string;
  snapCount: (slideId: string) => number;
  onDeck: (d: Deck) => void;
  /** Local change to one slide (edit / layout switch). snapshot=true stores the previous version first. */
  onSlide: (index: number, s: Slide, snapshot?: boolean) => void;
  onRewrite: (index: number, instruction: string) => Promise<void>;
  onUndo: (index: number) => void;
  onStop: () => void;
  /** Renders the app top bar with the editor's actions (download / generation status) on the right. */
  renderTopbar: (actions: preact.ComponentChildren) => preact.ComponentChildren;
  /** AI fact-check findings (null = not checked yet). */
  issues: FactIssue[] | null;
  checking: boolean;
  onFactcheck: () => void;
  onApplyIssue: (i: FactIssue) => void;
  onIgnoreIssue: (i: FactIssue) => void;
}

export function Editor(props: EditorProps) {
  const { deck, material, brief, ready, generating, partial, sample, error, snapCount, onDeck, onSlide, onRewrite, onUndo, onStop, renderTopbar, issues, checking, onFactcheck, onApplyIssue, onIgnoreIssue } = props;
  const [sel, setSel] = useState(0);
  const [proof, setProof] = useState(true);
  const [tab, setTab] = useState<"edit" | "check">("edit");
  const [instr, setInstr] = useState("");
  const [rewriting, setRewriting] = useState(false);
  const [stage, setStage] = useState<DeliverStage | "error" | null>(null);
  const [err, setErr] = useState("");
  const theme = THEMES[deck.theme];
  const built = useMemo(() => buildDeck(deck, material, domMeasurer), [deck, material]);
  const i = Math.min(sel, deck.slides.length - 1);
  const slide = deck.slides[i];
  const cur = built.slides[i];
  const check = built.checks[i];
  const sum = summarise(check);
  const isReady = ready[i] !== false;
  const doneCount = ready.filter(Boolean).length;
  const dataBox = cur.boxes.find((b) => b.kind === "chart" || b.kind === "table");
  const dataCount = dataBox && (dataBox.kind === "chart" || dataBox.kind === "table") ? dataBox.data.series.reduce((n, s) => n + s.values.filter((v) => v != null).length, 0) : 0;
  const sumAll = built.checks.filter((_, k) => ready[k] !== false).map(summarise).reduce((a, b) => ({ v: a.v + b.v, d: a.d + b.d, u: a.u + b.u }), { v: 0, d: 0, u: 0 });
  const rewriteEst = useMemo(() => estimateRewrite(brief, material, slide), [brief, material, slide, quality.value]);
  const snaps = snapCount(slide.id);
  // Drop findings the user already fixed by hand (quote no longer present).
  const live = (issues ?? []).filter((it) => {
    const s = deck.slides.find((x) => x.id === it.slideId);
    return !!s && !!applyFix(s, it);
  });
  const issuesOf = (sid: string) => live.filter((it) => it.slideId === sid);
  const fcEst = useMemo(() => estimateFactcheck(brief, material, deck), [brief, material, deck, quality.value]);

  async function download() {
    setErr("");
    try {
      await deliverPptx(deck, built, setStage);
      setTimeout(() => setStage(null), 4000);
    } catch (e) {
      const x = e as { code?: string; message?: string };
      setStage("error");
      setErr(`${x.code ? `[${x.code}] ` : ""}${x.message ?? String(e)}`);
    }
  }
  async function rewrite() {
    setRewriting(true);
    try {
      await onRewrite(i, instr);
      setInstr("");
    } finally {
      setRewriting(false);
    }
  }
  const busyDl = stage === "building" || stage === "uploading";

  return (
    <>
      {renderTopbar(<>
        {generating ? (
          <div class="gen" aria-live="polite">
            <span class="pulse" />
            成稿中 <b>{doneCount}/{deck.slides.length}</b>
            <button class="btn ghost sm" onClick={onStop}>
              停止
            </button>
          </div>
        ) : (
          <div class={`status-line${stage === "error" ? " err" : ""}`} aria-live="polite">
            {busyDl && <span class="spin" />}
            {stage === "building" && "正在生成 PPTX…"}
            {stage === "uploading" && "正在准备下载…"}
            {stage === "done" && "✓ 已开始下载"}
            {stage === "error" && `下载失败：${err}`}
          </div>
        )}
        <button class="btn ink" onClick={download} disabled={busyDl || generating} title={generating ? "成稿完成后可下载" : undefined}>
          <Icon name="download" />
          下载 PPTX
        </button>
      </>)}
      <main class="editor">
        <aside class="rail">
          <div class="rail-h">
            <b>{deck.title}</b>
            <span>{deck.slides.length} 页</span>
          </div>
          <div class="thumbs scroll">
            {deck.slides.map((s, k) => (
              <button class={`th${k === i ? " sel" : ""}`} key={s.id} onClick={() => setSel(k)} aria-label={`第 ${k + 1} 页：${s.title}`} aria-current={k === i}>
                <span class="k">{k + 1}</span>
                <span>
                  {ready[k] !== false ? (
                    <SlideView boxes={built.slides[k].boxes} theme={theme} width={168} />
                  ) : partial?.index === k ? (
                    <span class="writing">
                      <span class="wt">{s.title}</span>
                      <span class="wl" style={{ width: "90%" }} />
                      <span class="wl" style={{ width: "72%" }} />
                      <span class="stream">{partial.text.replace(/\s+/g, " ").slice(-60)}▍</span>
                    </span>
                  ) : (
                    <span class="ghost-slide">
                      <span class="gt">{s.title}</span>
                      <span class="gs">等待中 · {LAYOUT_NAME[s.layout]}</span>
                    </span>
                  )}
                  {ready[k] !== false && built.slides[k].overflow.length > 0 && <span class="flag">⚠ 文字过长</span>}
                  {issuesOf(s.id).length > 0 && <span class="flag">⚑ {issuesOf(s.id).length} 处待核实</span>}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section class="stage-wrap">
          <div class="stage-bar">
            <div class="where">
              <b>第 {i + 1} 页</b>
              <span class="muted">
                {LAYOUT_NAME[slide.layout]}
                {slide.sources?.length ? ` · 来源 ${slide.sources.join(" ")}` : ""}
              </span>
            </div>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <div class="legend-mini" title="整份稿件的数字校对统计">
                <span class="badge v">✓ 原文 {sumAll.v}</span>
                <span class="badge d">≈ 推算 {sumAll.d}</span>
                <span class="badge u">? {sumAll.u}</span>
                {checking ? <span class="badge d">核验中…</span> : issues != null && <span class={`badge ${live.length ? "u" : "v"}`}>{live.length ? `⚑ 待核实 ${live.length}` : "✓ 已核验"}</span>}
              </div>
              <button class="toggle" aria-pressed={proof} onClick={() => setProof(!proof)}>
                <span class="sw" />
                校对视图
              </button>
            </div>
          </div>
          <div class="stage">
            <div class="stage-inner" style={{ position: "relative" }}>
              <SlideView boxes={cur.boxes} theme={theme} proof={proof && isReady} verification={check} />
              {!isReady && <div class="stage-wait">AI 正在撰写这一页…</div>}
            </div>
          </div>
          <div class="notes">
            <span class="label">讲稿备注</span>
            <p>{slide.notes || <span class="muted">（这一页没有讲稿备注）</span>}</p>
            <span class="cnt">{[...(slide.notes ?? "")].length} 字</span>
          </div>
        </section>

        <aside class="props">
          <div class="props-body scroll">
            {sample && <p class="banner">这是内置示例稿件，不花额度。可以编辑、换版式、切换主题、下载 PPTX。</p>}
            {isOffline() && !sample && <p class="banner">离线演示模式：AI 返回模拟内容，不花额度。</p>}
            {error && <p class="err-line">{error}</p>}
            <div class="tabs" role="tablist">
              <button role="tab" aria-selected={tab === "edit"} class={tab === "edit" ? "on" : ""} onClick={() => setTab("edit")}>
                编辑
              </button>
              <button role="tab" aria-selected={tab === "check"} class={tab === "check" ? "on" : ""} onClick={() => setTab("check")}>
                校对 {sum.u + issuesOf(slide.id).length > 0 ? <span class="badge u">{sum.u + issuesOf(slide.id).length}</span> : null}
              </button>
            </div>

            {tab === "edit" ? (
              <>
                <div class="sect">
                  <h4>
                    版式 <span>切换不花额度</span>
                  </h4>
                  <div class="layouts">
                    {(["cover", "bullets", "chart", "stats", "compare", "table"] as LayoutId[]).map((l) => {
                      const ok = availableLayouts(slide, material).includes(l);
                      return (
                        <button key={l} class={`lt${slide.layout === l ? " on" : ""}`} disabled={!ok || !isReady} title={ok ? "" : "材料中没有表格，无法生成图表/表格"} onClick={() => onSlide(i, convertLayout(slide, l, material), true)}>
                          {LAYOUT_NAME[l]}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div class="sect">
                  <h4>
                    主题 <span>整份稿件</span>
                  </h4>
                  <div class="seg">
                    {(["biz", "ink"] as ThemeId[]).map((t) => (
                      <button key={t} class={deck.theme === t ? "on" : ""} onClick={() => onDeck({ ...deck, theme: t, updatedAt: Date.now() })}>
                        {THEMES[t].name}
                      </button>
                    ))}
                  </div>
                </div>
                {isReady && (
                  <div class="sect">
                    <h4>
                      文字 <span>改动自动保存</span>
                    </h4>
                    <SlideEditor slide={slide} material={material} onChange={(s) => onSlide(i, s)} />
                  </div>
                )}
              </>
            ) : (
              <>
              <div class="sect">
                <h4>
                  AI 核验 <span>对照材料核查文字</span>
                </h4>
                {checking ? (
                  <p class="empty-note"><span class="spin" /> 正在逐页核验…</p>
                ) : issues == null ? (
                  <p class="empty-note">还没有核验过这份稿件。</p>
                ) : live.length === 0 ? (
                  <p class="empty-note ok-note">✓ 未发现与材料不一致的说法。</p>
                ) : (
                  <p class="empty-note">全稿发现 {live.length} 处待核实{issuesOf(slide.id).length ? `，本页 ${issuesOf(slide.id).length} 处` : ""}。</p>
                )}
                <div class="issues">
                  {[...issuesOf(slide.id), ...live.filter((x) => x.slideId !== slide.id)].map((it) => {
                    const page = deck.slides.findIndex((x) => x.id === it.slideId);
                    return (
                      <div class={`issue ${it.severity}`} key={it.id}>
                        <div class="issue-h">
                          <button class="link-btn" onClick={() => setSel(page)}>第 {page + 1} 页</button>
                          <span class="muted">{it.path === "notes" ? "讲稿" : it.path === "title" ? "标题" : "正文"}</span>
                          <span class={`badge ${it.severity === "high" ? "u" : "d"}`}>{it.severity === "high" ? "矛盾/编造" : "需核实"}</span>
                        </div>
                        <p class="issue-q"><del>{it.quote}</del>{it.fix ? <> → <ins>{it.fix}</ins></> : it.fix === "" ? " → 删除" : null}</p>
                        <p class="issue-p">{it.problem}</p>
                        <div class="issue-a">
                          {it.fix === null ? (
                            <button class="btn sm" title="这一处没有可直接替换的改法，请手动修改" onClick={() => { setSel(page); setTab("edit"); }}>去手动修改</button>
                          ) : (
                            <button class="btn sm" onClick={() => onApplyIssue(it)}>采纳修改</button>
                          )}
                          <button class="btn ghost sm" onClick={() => onIgnoreIssue(it)}>忽略</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button class="btn sm" style={{ marginTop: "8px" }} onClick={onFactcheck} disabled={checking || generating}>
                  {issues == null ? "AI 核验全稿" : "重新核验"} · {fmtRange(fcEst)}
                </button>
              </div>
              <div class="sect">
                <h4>
                  数字校对 <span>本页 {sum.v + sum.d + sum.u + dataCount} 处</span>
                </h4>
                <div class="checks">
                  {dataCount > 0 && (
                    <div class="ck">
                      <span class="badge v">✓</span>
                      <span>
                        <span class="n">全部 {dataCount} 个</span> <span class="why">{slide.layout === "chart" ? "图表" : "表格"}数字由程序直接读取</span>
                      </span>
                      <span class="tag t">{(slide.layout === "chart" ? slide.chart.data : slide.layout === "table" ? slide.data : null)?.table}</span>
                    </div>
                  )}
                  {check.checks.map((c) => (
                    <div class="ck" key={c.raw}>
                      <span class={`badge ${c.verdict}`}>{c.verdict === "v" ? "✓" : c.verdict === "d" ? "≈" : "?"}</span>
                      <span>
                        <span class="n">{c.raw}</span> <span class="why">{c.verdict === "v" ? "原文" : c.verdict === "d" ? c.why : "材料中查无出处，请核实"}</span>
                      </span>
                      {c.source ? <span class={`tag${c.source.startsWith("T") ? " t" : ""}`}>{c.source}</span> : <span />}
                    </div>
                  ))}
                  {check.gaps > 0 && (
                    <div class="ck">
                      <span class="badge u">?</span>
                      <span>
                        <span class="n">[待补充]</span> <span class="why">材料中未提供，请补充</span>
                      </span>
                      <span />
                    </div>
                  )}
                  {dataCount === 0 && check.checks.length === 0 && check.gaps === 0 && <p class="empty-note">这一页没有需要校对的数字。</p>}
                </div>
              </div>
              </>
            )}
          </div>
          <div class="props-foot">
            <div class="rewrite">
              <textarea rows={2} placeholder="让 AI 重写这一页，例如：标题更直接，点出 9 月原因" value={instr} onInput={(e) => setInstr((e.target as HTMLTextAreaElement).value)} disabled={!isReady || generating} />
              <div class="quick">
                {QUICK.map((q) => (
                  <button key={q} onClick={() => setInstr(q)} disabled={!isReady || generating}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
            <button class="btn stamp" style={{ width: "100%" }} onClick={rewrite} disabled={!isReady || generating || rewriting}>
              <Icon name="spark" />
              {rewriting ? "正在重写…" : "AI 重写本页"}
              <span class="cost">{fmtRange(rewriteEst)}</span>
            </button>
            <div class="snap">
              <span>改坏了也没关系</span>
              <button class="link-btn" disabled={!snaps} onClick={() => onUndo(i)}>
                回退到上一版{snaps ? `（${snaps}）` : ""}
              </button>
            </div>
            {__ANNA_DEBUG__ && (
              <button class="btn sm" onClick={() => void call("window", "open_view", { view: "debug" })}>
                打开 Spike 面板（调试构建）
              </button>
            )}
          </div>
        </aside>
      </main>
    </>
  );
}
