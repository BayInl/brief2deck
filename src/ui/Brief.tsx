// Screen ①: paste material, set the brief, generate the storyline.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { StoryPeek } from "../ai/pipeline";
import type { BriefParams, Material, ThemeId } from "../deck/types";
import { SCENES } from "../deck/types";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import { estimateStoryline } from "../ai/pipeline";
import { fmtRange, MODEL_CHAIN, QUALITY_LABEL, QUALITY_ORDER, quality } from "../ai/models";
import { setQuality } from "./state";
import { SlideView } from "../render/SlideView";
import { THEMES } from "../render/theme";
import { buildDeck } from "./build";
import { domMeasurer } from "../render/measure-dom";
import { Icon } from "./icons";
import { isOffline } from "./services";

const TOKEN_LIMIT = 8000;
const PAGES = [6, 8, 10, 12];

export interface BriefProps {
  brief: BriefParams;
  materialText: string;
  material: Material;
  busy: boolean;
  error: string;
  onBrief: (b: BriefParams) => void;
  onMaterial: (t: string) => void;
  onGenerate: () => void;
  onOpenSample: () => void;
  /** Live view of the storyline being written (titles so far). */
  peek?: (StoryPeek & { t0: number }) | null;
  onStop?: () => void;
}

export function Brief({ brief, materialText, material, busy, error, onBrief, onMaterial, onGenerate, onOpenSample, peek, onStop }: BriefProps) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!busy || !peek) return;
    const tick = () => setSecs(Math.max(0, Math.round((Date.now() - peek.t0) / 1000)));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [busy, peek?.t0]);
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof BriefParams>(k: K, v: BriefParams[K]) => onBrief({ ...brief, [k]: v });
  const over = material.tokens > TOKEN_LIMIT;
  const empty = !materialText.trim() && !brief.topic.trim();
  const est = useMemo(() => estimateStoryline(brief, material), [brief, material, quality.value]);
  const ratio = Math.min(1, material.tokens / TOKEN_LIMIT);
  const covers = useMemo(() => {
    const base = sampleDeck(0);
    const cover = { id: "c", layout: "cover" as const, title: brief.topic || base.title, kicker: brief.scene, subtitle: brief.thesisHint || (brief.topic ? undefined : base.thesis) };
    const deck = { ...base, title: cover.title, slides: [cover], meta: { ...base.meta, org: brief.org || "汇报人" } };
    return Object.fromEntries((["biz", "ink"] as ThemeId[]).map((t) => [t, buildDeck({ ...deck, theme: t }, material, domMeasurer).slides[0].boxes]));
  }, [brief.topic, brief.thesisHint, brief.org, material]);

  return (
    <main class="brief">
      <section class="desk rise">
        <div class="desk-h">
          <div>
            <h1>把材料交给我</h1>
            <p>
              粘贴周报、复盘笔记或从 Excel 复制的表格。<b>图表和数字只会来自这里</b>，每段都会编号以便追溯。
            </p>
          </div>
          <div class="desk-actions">
            <button class="btn" onClick={() => onMaterial(SAMPLE_MATERIAL)}>
              <Icon name="doc" />
              填入示例材料（0 CU，可改）
            </button>
            <button class="btn ghost" onClick={() => onMaterial("")} disabled={!materialText}>
              清空
            </button>
          </div>
        </div>

        <div class="paper">
          <textarea
            class="lines-input scroll"
            aria-label="材料"
            placeholder={"例：\nQ3 华东区总营收 3,450 万元，同比增长 18%……\n\n从 Excel 复制的表格可以直接粘贴：\n月份\t营收（万）\n7月\t1200"}
            value={materialText}
            onInput={(e) => onMaterial((e.target as HTMLTextAreaElement).value)}
          />
          {busy && peek && (
            <div class="thinking" aria-live="polite">
              <div class="tk-h">
                <span class="pulse" />
                <b>正在梳理故事线</b>
                <span class="muted">{secs} 秒</span>
                {onStop && (
                  <button class="btn ghost sm" onClick={onStop}>
                    停止
                  </button>
                )}
              </div>
              <ol class="tk-steps">
                <li class="on">读材料，给每段编号</li>
                <li class={peek.thesis ? "on" : secs > 2 ? "now" : ""}>提炼一句话核心结论</li>
                <li class={peek.items.length ? (peek.items.length >= brief.pages ? "on" : "now") : ""}>逐页写观点句标题{peek.items.length ? ` · ${peek.items.length} 页` : ""}</li>
              </ol>
              {peek.thesis && <p class="tk-thesis">{peek.thesis}</p>}
              {peek.items.length > 0 && (
                <ol class="tk-items">
                  {peek.items.map((t, k) => (
                    <li key={k} class="rise">
                      <span>{k + 1}</span>
                      {t}
                    </li>
                  ))}
                </ol>
              )}
              <p class="tk-fine">写完后你可以逐条改标题、换版式、调顺序；确认之后才生成全文。</p>
            </div>
          )}
          <div class="parse">
            <span class="stat">
              <b>{material.paragraphs.length}</b> 段
            </span>
            <span class="stat">
              <b>{material.tables.length}</b> 张表
            </span>
            <div class="budget">
              <span class="track">
                <i class={over ? "bad" : ratio > 0.8 ? "warn" : ""} style={{ width: `${ratio * 100}%` }} />
              </span>
              <span class={over ? "over" : ""}>
                <b class="latin">{(material.tokens / 1000).toFixed(1)}k</b> / 8k token{over ? "，请删减" : ""}
              </span>
            </div>
            <div class="tags">
              {material.paragraphs.length > 0 && <span class="tag">S1–S{material.paragraphs.length}</span>}
              {material.tables.slice(0, 3).map((t) => (
                <span class="tag t" key={t.id} title={t.headers.join(" | ")}>
                  {t.id} {t.name.slice(0, 8)} {t.rows.length}×{t.headers.length}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <aside class="params card rise">
        <div class="p-body scroll">
          <h2>
            这份汇报 <span>30 秒设置</span>
          </h2>
          <div class="field">
            <label class="label" for="f-topic">
              主题{materialText.trim() ? "（可选）" : ""}
            </label>
            <input id="f-topic" class="input" value={brief.topic} placeholder="如：华东区 Q3 销售复盘" onInput={(e) => set("topic", (e.target as HTMLInputElement).value)} />
          </div>
          <div class="field">
            <span class="label">场景</span>
            <div class="chips" role="radiogroup" aria-label="场景">
              {SCENES.map((s) => (
                <button key={s} class={`chip${brief.scene === s ? " on" : ""}`} role="radio" aria-checked={brief.scene === s} onClick={() => set("scene", s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div class="row2">
            <div class="field">
              <label class="label" for="f-aud">
                受众
              </label>
              <input id="f-aud" class="input" value={brief.audience} placeholder="如：销售 VP" onInput={(e) => set("audience", (e.target as HTMLInputElement).value)} />
            </div>
            <div class="field">
              <span class="label">页数</span>
              <div class="seg" role="radiogroup" aria-label="页数">
                {PAGES.map((n) => (
                  <button key={n} class={brief.pages === n ? "on" : ""} role="radio" aria-checked={brief.pages === n} onClick={() => set("pages", n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div class="field">
            <label class="label" for="f-thesis">
              最想表达的结论（可选）
            </label>
            <textarea id="f-thesis" class="input" value={brief.thesisHint} placeholder="如：Q3 达标但 9 月放缓，Q4 要先解决经销商库存" onInput={(e) => set("thesisHint", (e.target as HTMLTextAreaElement).value)} />
          </div>
          <div class="field">
            <label class="label" for="f-org">
              汇报人 / 部门（可选）
            </label>
            <input id="f-org" class="input" value={brief.org} placeholder="会显示在封面" onInput={(e) => set("org", (e.target as HTMLInputElement).value)} />
          </div>
          <div class="field">
            <span class="label">主题风格</span>
            <div class="themes">
              {(["biz", "ink"] as ThemeId[]).map((t) => (
                <button key={t} class={`theme-opt${brief.theme === t ? " on" : ""}`} aria-pressed={brief.theme === t} onClick={() => set("theme", t)}>
                  <SlideView boxes={covers[t]} theme={THEMES[t]} width={140} />
                  <span class="nm">
                    {THEMES[t].name} {brief.theme === t && <span class="check">✓</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div class="p-foot">
          <div class="cta">
            {isOffline() && <p class="offline">离线演示模式：未连接 Anna，AI 返回的是模拟内容，不花额度。</p>}
            {error && <p class="err-line">{error}</p>}
            {touched && empty && <p class="err-line">请粘贴材料，或者至少填写主题。</p>}
            <button
              class="btn stamp lg"
              disabled={busy || over}
              onClick={() => {
                setTouched(true);
                if (!empty) onGenerate();
              }}
            >
              {busy ? "正在生成故事线…" : "生成故事线"}
              <span class="cost">{fmtRange(est)}</span>
            </button>
            <div class="seg q-seg" role="radiogroup" aria-label="生成质量">
              {(["standard", "saver"] as const).map((q) => (
                <button key={q} role="radio" aria-checked={quality.value === q} class={quality.value === q ? "on" : ""} title={q === "standard" ? "MiniMax M3：标题更准，一份约 2–3 CU" : "Qwen Flash：更便宜，一份约 1 CU"} onClick={() => setQuality(q)}>
                  {QUALITY_LABEL[q]}
                  <small>{q === "standard" ? "≈2–3 CU/份" : "≈1 CU/份"}</small>
                </button>
              ))}
            </div>
            <div class="fine">
              <Icon name="info" />
              先出故事线，确认后才生成全文。模型 {MODEL_CHAIN[QUALITY_ORDER[quality.value][0]].label}。
            </div>
          </div>
          <a
            class="sample-link"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              onOpenSample();
            }}
          >
            <span>
              没有材料？<b>直接看示例成稿（0 CU）</b>
            </span>
            <span class="tag muted">不调用 AI</span>
          </a>
        </div>
      </aside>
    </main>
  );
}
