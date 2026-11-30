// Deck viewer — the editor skeleton for step 1: thumbnails, stage with proof view,
// theme switch, per-slide number checks, speaker notes and PPTX download.
// Editing / AI actions arrive in step 2.
import { useMemo, useState } from "preact/hooks";
import type { Deck, Material, ThemeId } from "../deck/types";
import { SlideView } from "../render/SlideView";
import { THEMES } from "../render/theme";
import { domMeasurer } from "../render/measure-dom";
import { summarise } from "../deck/verify";
import { buildDeck } from "./build";
import { deliverPptx, type DeliverStage } from "../export/deliver";
import { Icon } from "./icons";
import { Topbar } from "./Topbar";
import { call } from "../sdk/anna";

const LAYOUT_NAME: Record<string, string> = { cover: "封面", bullets: "要点", chart: "图表", stats: "数据卡", compare: "对比", table: "表格" };

export function Viewer({ deck, material, onDeck, sample }: { deck: Deck; material: Material; onDeck: (d: Deck) => void; sample?: boolean }) {
  const [sel, setSel] = useState(0);
  const [proof, setProof] = useState(true);
  const [stage, setStage] = useState<DeliverStage | "error" | null>(null);
  const [err, setErr] = useState("");
  const theme = THEMES[deck.theme];
  const built = useMemo(() => buildDeck(deck, material, domMeasurer), [deck, material]);
  const slide = deck.slides[sel];
  const cur = built.slides[sel];
  const check = built.checks[sel];
  const sum = summarise(check);
  const dataBox = cur.boxes.find((b) => b.kind === "chart" || b.kind === "table");
  const dataCount = dataBox && (dataBox.kind === "chart" || dataBox.kind === "table") ? dataBox.data.series.reduce((n, s) => n + s.values.filter((v) => v != null).length, 0) : 0;
  const sumAll = built.checks.map(summarise).reduce((a, b) => ({ v: a.v + b.v, d: a.d + b.d, u: a.u + b.u }), { v: 0, d: 0, u: 0 });

  const setTheme = (t: ThemeId) => onDeck({ ...deck, theme: t, updatedAt: Date.now() });
  const themePreviews = useMemo(
    () => Object.fromEntries((["biz", "ink"] as ThemeId[]).map((t) => [t, buildDeck({ ...deck, theme: t, slides: [deck.slides[0]] }, material, domMeasurer).slides[0].boxes])),
    [deck.slides, deck.title, material],
  );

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

  const busy = stage === "building" || stage === "uploading";
  return (
    <>
      <Topbar step={3}>
        <div class={`status-line${stage === "error" ? " err" : ""}`} aria-live="polite">
          {busy && <span class="spin" />}
          {stage === "building" && "正在生成 PPTX…"}
          {stage === "uploading" && "正在准备下载…"}
          {stage === "done" && "✓ 已开始下载"}
          {stage === "error" && `下载失败：${err}`}
        </div>
        <button class="btn ink" onClick={download} disabled={busy}>
          <Icon name="download" />
          下载 PPTX
        </button>
      </Topbar>
      <main class="editor">
        <aside class="rail">
          <div class="rail-h">
            <b>{deck.title}</b>
            <span>{deck.slides.length} 页</span>
          </div>
          <div class="thumbs scroll">
            {deck.slides.map((s, i) => (
              <button class={`th${i === sel ? " sel" : ""}`} key={s.id} onClick={() => setSel(i)} aria-label={`第 ${i + 1} 页：${s.title}`} aria-current={i === sel}>
                <span class="k">{i + 1}</span>
                <span>
                  <SlideView boxes={built.slides[i].boxes} theme={theme} width={168} />
                  {built.slides[i].overflow.length > 0 && <span class="flag">⚠ 文字过长</span>}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section class="stage-wrap">
          <div class="stage-bar">
            <div class="where">
              <b>第 {sel + 1} 页</b>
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
              </div>
              <button class="toggle" aria-pressed={proof} onClick={() => setProof(!proof)}>
                <span class="sw" />
                校对视图
              </button>
            </div>
          </div>
          <div class="stage">
            <div class="stage-inner">
              <SlideView boxes={cur.boxes} theme={theme} proof={proof} verification={check} />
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
            {sample && <p class="banner">这是内置示例稿件，不花额度。数字全部来自示例材料，可以切换主题、打开校对视图、下载 PPTX。</p>}
            <div class="sect">
              <h4>
                主题 <span>切换不花额度</span>
              </h4>
              <div class="themes2">
                {(["biz", "ink"] as ThemeId[]).map((t) => (
                  <button key={t} class="theme-btn" aria-pressed={deck.theme === t} onClick={() => setTheme(t)}>
                    <SlideView boxes={themePreviews[t]} theme={THEMES[t]} width={118} />
                    <span class="nm">{THEMES[t].name}</span>
                  </button>
                ))}
              </div>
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
                {check.checks.length === 0 && check.gaps === 0 && dataCount === 0 && <p class="empty-note">这一页没有需要校对的数字。</p>}
                {check.checks.map((c) => (
                  <div class="ck" key={c.raw}>
                    <span class={`badge ${c.verdict}`}>{c.verdict === "v" ? "✓" : c.verdict === "d" ? "≈" : "?"}</span>
                    <span>
                      <span class="n">{c.raw}</span> <span class="why">{c.verdict === "v" ? "原文" : c.verdict === "d" ? c.why : "材料中查无出处"}</span>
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
              </div>
            </div>
            {slide.layout === "chart" || slide.layout === "table" ? (
              <div class="sect">
                <h4>
                  数据来源 <span>由程序读取，不经过模型</span>
                </h4>
                <p class="empty-note">
                  {(() => {
                    const ref = slide.layout === "chart" ? slide.chart.data : slide.data;
                    const t = material.tables.find((x) => x.id === ref.table);
                    return t ? `${t.id} ${t.name} · 类别「${ref.category}」· 数值「${ref.values.join("、")}」` : `找不到 ${ref.table}`;
                  })()}
                </p>
              </div>
            ) : null}
          </div>
          <div class="props-foot">
            <p class="empty-note">单页 AI 重写、换版式和文字编辑将在下一步加入。</p>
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
