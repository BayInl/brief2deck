// Screen ③: streaming generation, preview with proof view, editing, AI rewrite, PPTX download.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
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
import { safeFilename } from "../delivery/download";
import { fit169, fixable, LAYOUT_NAME, layoutName, pathLabel, precheck, precheckClean, severityLabel, type PrecheckResult } from "./logic";
import { Present } from "./Present";
import type { PageOp } from "./App";
import { Precheck } from "./Precheck";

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
  /** Page management (move / duplicate / delete / insert / restore); returns the page to select. */
  onPages?: (op: PageOp) => number;
  /** Renders the app top bar with the editor's actions (download / generation status) on the right. */
  renderTopbar: (actions: preact.ComponentChildren) => preact.ComponentChildren;
  /** AI fact-check findings (null = not checked yet). */
  issues: FactIssue[] | null;
  checking: boolean;
  onFactcheck: () => void;
  /** Applies one finding (pushes an undo snapshot first). Resolves when the slide is updated. */
  onApplyIssue: (i: FactIssue) => Promise<void> | void;
  onIgnoreIssue: (i: FactIssue) => void;
}

export function Editor(props: EditorProps) {
  const { deck, material, brief, ready, generating, partial, sample, error, snapCount, onDeck, onSlide, onRewrite, onUndo, onStop, onPages, renderTopbar, issues, checking, onFactcheck, onApplyIssue, onIgnoreIssue } = props;
  const [sel, setSel] = useState(0);
  const [proof, setProof] = useState(true);
  const [tab, setTab] = useState<"edit" | "check">("edit");
  const [instr, setInstr] = useState("");
  const [rewriting, setRewriting] = useState(false);
  const [stage, setStage] = useState<DeliverStage | "error" | null>(null);
  const [err, setErr] = useState("");
  const [presenting, setPresenting] = useState(false);
  const [pre, setPre] = useState<PrecheckResult | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: number; restore?: { k: number; slide: Slide } } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  // The rewrite box is collapsible so it never crushes the fields in a short (≈560 px) window.
  const [rwOpen, setRwOpen] = useState(() => window.innerHeight > 720);
  // Follow the window: collapse the rewrite box when the app window becomes short, reopen when it grows tall again.
  useEffect(() => {
    let tall = window.innerHeight > 720;
    const onResize = () => {
      const now = window.innerHeight > 720;
      if (now !== tall) setRwOpen(now);
      tall = now;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rwRef = useRef<HTMLTextAreaElement>(null);
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });
  const toastTimer = useRef<number | undefined>(undefined);
  const flashTimer = useRef<number | undefined>(undefined);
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
  const autoFixes = fixable(live);

  // Keep the selected thumbnail in view (fact-check jumps, presentation exit, precheck links).
  useEffect(() => {
    thumbsRef.current?.querySelector<HTMLElement>(`[data-k="${i}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [i]);
  // Stage: the largest 16:9 slide that fits the free space (max 820 px wide).
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setStageBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    setStageBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => (window.clearTimeout(toastTimer.current), window.clearTimeout(flashTimer.current)), []);
  const stageW = fit169(Math.min(stageBox.w, 820), stageBox.h).width;

  const showToast = (text: string, undo?: number, restore?: { k: number; slide: Slide }) => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, undo, restore });
    toastTimer.current = window.setTimeout(() => setToast(null), undo != null || restore ? 7000 : 4500);
  };
  const canPages = !!onPages && !generating;
  const page = (op: PageOp, msg?: string) => {
    if (!onPages) return;
    const removed = op.kind === "remove" ? { k: op.k, slide: deck.slides[op.k] } : undefined;
    const next = onPages(op);
    setSel(next);
    if (removed) showToast(`已删除第 ${removed.k + 1} 页`, undefined, removed);
    else if (msg) showToast(msg);
  };
  /** Select a slide and briefly highlight it (thumbnail + stage). */
  const jump = (k: number) => {
    if (k < 0 || k >= deck.slides.length) return;
    setSel(k);
    window.clearTimeout(flashTimer.current);
    setFlash(null);
    requestAnimationFrame(() => setFlash(deck.slides[k].id));
    flashTimer.current = window.setTimeout(() => setFlash(null), 1400);
  };

  async function applyOne(it: FactIssue) {
    const page = deck.slides.findIndex((x) => x.id === it.slideId);
    setApplying(true);
    try {
      await onApplyIssue(it);
    } finally {
      setApplying(false);
    }
    if (page >= 0) jump(page);
    if (sample) showToast("已采纳");
    else showToast("已采纳，可回退", page >= 0 ? page : undefined);
  }
  async function applyAll() {
    const list = autoFixes;
    if (!list.length) return;
    setApplying(true);
    try {
      // Sequentially: every apply reads the live deck, so later fixes see earlier ones.
      for (const it of list) await onApplyIssue(it);
    } finally {
      setApplying(false);
    }
    showToast(sample ? `已采纳 ${list.length} 处` : `已采纳 ${list.length} 处，可在各页"回退到上一版"`);
  }

  /** "下载 PPTX": precheck first; a clean deck downloads right away. */
  function requestDownload() {
    const r = precheck(deck, built, live);
    if (precheckClean(r)) void download();
    else setPre(r);
  }
  async function download() {
    setErr("");
    setPre(null);
    try {
      // material: added by pptx export
      await deliverPptx(deck, built, setStage, material);
      setStage(null);
      const name = safeFilename(deck.title || "汇报").replace(/\.pptx$/, "");
      const withNotes = deck.slides.some((x) => x.notes?.trim());
      showToast(`《${name}》.pptx · ${deck.slides.length} 页 · 原生可编辑${withNotes ? " · 讲稿已写入备注" : ""}`);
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
  const closePresent = useCallback((k: number) => {
    setPresenting(false);
    setSel(k);
  }, []);
  const isClosing = slide.layout === "cover" && slide.variant === "closing";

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
        <button class="btn" onClick={() => setPresenting(true)} disabled={generating} title={generating ? "成稿完成后可演示" : "全屏演示（不花额度）· 从当前页开始"}>
          <Icon name="play" />
          演示
        </button>
        <button class="btn stamp" onClick={requestDownload} disabled={busyDl || generating} title={generating ? "成稿完成后可下载" : undefined}>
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
          <div class="thumbs scroll" ref={thumbsRef}>
            {deck.slides.map((s, k) => (
              <div class={`th-wrap${k === i ? " sel" : ""}`} key={s.id}>
              <button class={`th${k === i ? " sel" : ""}${flash === s.id ? " flash" : ""}`} data-k={k} onClick={() => setSel(k)} aria-label={`第 ${k + 1} 页：${s.title}`} aria-current={k === i}>
                <span class="k">{k + 1}</span>
                <span class="th-body">
                  {ready[k] !== false ? (
                    <SlideView boxes={built.slides[k].boxes} theme={theme} />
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
                      <span class="gs">等待中 · {layoutName(s)}</span>
                    </span>
                  )}
                  {ready[k] !== false && built.slides[k].overflow.length > 0 && <span class="flag">⚠ 文字过长</span>}
                  {issuesOf(s.id).length > 0 && <span class="flag">⚑ {issuesOf(s.id).length} 处待核实</span>}
                </span>
              </button>
              {canPages && (
                <div class="th-ops" role="toolbar" aria-label={`第 ${k + 1} 页操作`}>
                  <button class="ib" title="上移" aria-label={`第 ${k + 1} 页上移`} disabled={k === 0} onClick={() => page({ kind: "move", k, dir: -1 })}>↑</button>
                  <button class="ib" title="下移" aria-label={`第 ${k + 1} 页下移`} disabled={k === deck.slides.length - 1} onClick={() => page({ kind: "move", k, dir: 1 })}>↓</button>
                  <button class="ib" title="复制这一页" aria-label={`复制第 ${k + 1} 页`} onClick={() => page({ kind: "dup", k }, `已复制第 ${k + 1} 页`)}>⧉</button>
                  <button class="ib danger" title="删除这一页（可撤销）" aria-label={`删除第 ${k + 1} 页`} disabled={deck.slides.length <= 1} onClick={() => page({ kind: "remove", k })}>✕</button>
                </div>
              )}
              </div>
            ))}
            {canPages && (
              <button class="th-add" onClick={() => page({ kind: "insert", k: i }, `已在第 ${i + 1} 页后插入新页`)} title="在当前页后插入空白页（不花额度）">
                ＋ 新增一页
              </button>
            )}
          </div>
        </aside>

        <section class="stage-wrap">
          <div class="stage-bar">
            <div class="where">
              <b>第 {i + 1} 页</b>
              <span class="muted">
                {layoutName(slide)}
                {slide.sources?.length ? ` · 来源 ${slide.sources.join(" ")}` : ""}
              </span>
            </div>
            <div class="stage-tools">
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
          <div class="stage" ref={stageRef}>
            <div class={`stage-inner${flash === slide.id ? " flash" : ""}`} style={{ position: "relative", width: stageW ? `${stageW}px` : undefined }}>
              {stageW > 0 && <SlideView boxes={cur.boxes} theme={theme} proof={proof && isReady} verification={check} width={stageW} />}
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
                  {isClosing ? (
                    <div class="layouts">
                      <button class="lt" disabled={!isReady} onClick={() => onSlide(i, { ...slide, variant: "cover" }, true)}>
                        {LAYOUT_NAME.cover}
                      </button>
                      <button class="lt on" disabled={!isReady}>
                        {LAYOUT_NAME.closing}
                      </button>
                    </div>
                  ) : (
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
                  )}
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
                  <div class="issues-sum">
                    <p class="empty-note">全稿发现 {live.length} 处待核实{issuesOf(slide.id).length ? `，本页 ${issuesOf(slide.id).length} 处` : ""}。</p>
                    {autoFixes.length > 0 && (
                      <button class="btn sm" onClick={() => void applyAll()} disabled={applying || generating} title="依次采纳所有给出了改法的建议；每页都可以回退">
                        全部采纳 ({autoFixes.length})
                      </button>
                    )}
                  </div>
                )}
                <div class="issues">
                  {[...issuesOf(slide.id), ...live.filter((x) => x.slideId !== slide.id)].map((it) => {
                    const page = deck.slides.findIndex((x) => x.id === it.slideId);
                    return (
                      <div class={`issue ${it.severity}${page === i ? " here" : ""}`} key={it.id} onClick={() => jump(page)} title={`查看第 ${page + 1} 页`}>
                        <div class="issue-h">
                          <span class="issue-page">第 {page + 1} 页</span>
                          <span class="muted">{pathLabel(it.path)}</span>
                          <span class={`badge ${it.severity === "high" ? "u" : "d"}`}>{severityLabel(it.severity)}</span>
                        </div>
                        <p class="issue-q"><del>{it.quote}</del>{it.fix ? <> → <ins>{it.fix}</ins></> : it.fix === "" ? " → 删除" : null}</p>
                        <p class="issue-p">{it.problem}</p>
                        <div class="issue-a" onClick={(e) => e.stopPropagation()}>
                          {it.fix === null ? (
                            <button class="btn sm" title="这一处没有可直接替换的改法，请手动修改" onClick={() => { jump(page); setTab("edit"); }}>去手动修改</button>
                          ) : (
                            <button class="btn sm" disabled={applying} onClick={() => void applyOne(it)}>采纳</button>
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
          <div class={`props-foot${rwOpen ? " open" : ""}`}>
            {rwOpen ? (
              <>
                <div class="rewrite">
                  <textarea ref={rwRef} rows={2} placeholder="让 AI 重写这一页，例如：标题更直接，点出 9 月原因" value={instr} onInput={(e) => setInstr((e.target as HTMLTextAreaElement).value)} disabled={!isReady || generating} />
                  <div class="quick">
                    {QUICK.map((q) => (
                      <button key={q} onClick={() => setInstr(q)} disabled={!isReady || generating}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
                <div class="rw-row">
                  <button class="btn rw-btn" onClick={rewrite} disabled={!isReady || generating || rewriting}>
                    <Icon name="spark" />
                    {rewriting ? "正在重写…" : "AI 重写本页"}
                    <span class="cost">{fmtRange(rewriteEst)}</span>
                  </button>
                  <button class="btn ghost sm" onClick={() => setRwOpen(false)} aria-label="收起 AI 重写" title="收起">
                    收起
                  </button>
                </div>
              </>
            ) : (
              <button
                class="btn rw-btn"
                onClick={() => {
                  setRwOpen(true);
                  requestAnimationFrame(() => rwRef.current?.focus());
                }}
                disabled={!isReady || generating || rewriting}
                aria-expanded={false}
              >
                <Icon name="spark" />
                {rewriting ? "正在重写…" : "AI 重写本页…"}
                <span class="cost">{fmtRange(rewriteEst)}</span>
              </button>
            )}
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
      {toast && (
        <div class="toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.restore && onPages && (
            <button
              class="link-btn"
              onClick={() => {
                const r = toast.restore!;
                setToast(null);
                setSel(onPages({ kind: "restore", k: r.k, slide: r.slide }));
              }}
            >
              撤销
            </button>
          )}
          {toast.undo != null && snapCount(deck.slides[toast.undo]?.id ?? "") > 0 && (
            <button
              class="link-btn"
              onClick={() => {
                const k = toast.undo as number;
                setToast(null);
                setSel(k);
                onUndo(k);
              }}
            >
              回退
            </button>
          )}
        </div>
      )}
      {pre && <Precheck result={pre} onJump={(k) => (setPre(null), setTab("edit"), jump(k))} onDownload={() => void download()} onCancel={() => setPre(null)} />}
      {presenting && <Present deck={deck} built={built} start={i} onClose={closePresent} />}
    </>
  );
}
