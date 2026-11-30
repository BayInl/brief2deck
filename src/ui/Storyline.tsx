// Screen ②: review and edit the storyline before spending on the full deck.
import { Fragment } from "preact";
import { useMemo } from "preact/hooks";
import type { BriefParams, LayoutId, Material, OutlineItem, Storyline as Story } from "../deck/types";
import { estimateDeck } from "../ai/pipeline";
import { estimateFactcheckForPages } from "../ai/factcheck";
import { fmtRange, fmtCU, quality } from "../ai/models";
import { isOffline } from "./services";
import { extractNumbers } from "../material/numbers";

const LAYOUT_LABEL: Record<string, string> = { cover: "封面", closing: "结尾", bullets: "要点", stats: "数据卡", compare: "对比", chart: "图表", table: "表格" };

export interface StorylineProps {
  brief: BriefParams;
  material: Material;
  story: Story;
  storyCost: number;
  verify: boolean;
  onVerify: (v: boolean) => void;
  busy: boolean;
  error: string;
  onStory: (s: Story) => void;
  onRegenerate: () => void;
  onConfirm: () => void;
}

export function Storyline({ brief, material, story, storyCost, verify, onVerify, busy, error, onStory, onRegenerate, onConfirm }: StorylineProps) {
  const est = useMemo(() => {
    const d = estimateDeck(brief, material, story);
    if (!verify) return d;
    const v = estimateFactcheckForPages(material, story.items.length);
    return [d[0] + v[0], d[1] + v[1]] as [number, number];
  }, [brief, material, story, verify, quality.value]);
  const setItems = (items: OutlineItem[]) => onStory({ ...story, items: items.map((it, i) => ({ ...it, id: `s${i + 1}` })) });
  const upd = (i: number, patch: Partial<OutlineItem>) => setItems(story.items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= story.items.length) return;
    const xs = [...story.items];
    [xs[i], xs[j]] = [xs[j], xs[i]];
    setItems(xs);
  };
  const layouts: (LayoutId | "closing")[] = material.tables.length ? ["cover", "bullets", "stats", "compare", "chart", "table", "closing"] : ["cover", "bullets", "stats", "compare", "closing"];
  const gapFor = (page: number) => story.gaps.filter((g) => g.page === page);
  const looseGaps = story.gaps.filter((g) => !g.page || g.page > story.items.length);
  // No numbers in the material: tell the user up front that nothing will be invented.
  const noNumbers = useMemo(() => !material.tables.length && extractNumbers(material.text).length === 0, [material]);
  const sections: (string | undefined)[] = story.items.map((it, i) => (it.section && it.section !== story.items[i - 1]?.section ? it.section : undefined));

  return (
    <main class="story">
      <div class="story-h rise">
        <div class="thesis">
          <div class="label">核心结论 · 一句话（可直接改）</div>
          <textarea rows={2} value={story.thesis} aria-label="核心结论" onInput={(e) => onStory({ ...story, thesis: (e.target as HTMLTextAreaElement).value })} />
        </div>
        <div class="meta-line">
          <span class="pill">{brief.scene}</span>
          {brief.audience && <span class="pill">{brief.audience}</span>}
          <span class="pill">{story.items.length} 页</span>
        </div>
      </div>

      <div class="sheet-list scroll">
        <div class="cols-h">
          <span style={{ textAlign: "center" }}>页</span>
          <span>观点句标题（可直接改）</span>
          <span>版式</span>
          <span>来源</span>
          <span class="margin-h">批注</span>
        </div>
        {(looseGaps.length > 0 || noNumbers) && (
          <div class="gap-notes">
            {noNumbers && (
              <div class="note o" role="note">
                <b>未提供数据</b>：不会编造数字，含数据的位置会留空待填
              </div>
            )}
            {looseGaps.map((g, k) => (
              <div class="note o" key={k}>
                <b>材料缺口</b>：{g.text}
              </div>
            ))}
          </div>
        )}
        {story.items.map((it, i) => {
          const sel = it.variant === "closing" ? "closing" : it.layout;
          const isData = it.layout === "chart" || it.layout === "table";
          const gaps = gapFor(i + 1);
          return (
            <Fragment key={it.id}>
              {sections[i] && (
                <div class="sec">
                  <b>{sections[i]}</b>
                </div>
              )}
              <div class="srow">
                <div class="no">{i + 1}</div>
                <div class="ttl">
                  <input class="t" value={it.title} aria-label={`第 ${i + 1} 页标题`} onInput={(e) => upd(i, { title: (e.target as HTMLInputElement).value })} />
                  {it.intent && <div class="i">{it.intent}</div>}
                </div>
                <span class="lay">
                  <select
                    aria-label={`第 ${i + 1} 页版式`}
                    value={sel}
                    onChange={(e) => {
                      const v = (e.target as HTMLSelectElement).value;
                      upd(i, v === "closing" ? { layout: "cover", variant: "closing" } : { layout: v as LayoutId, variant: undefined });
                    }}
                  >
                    {layouts.map((l) => (
                      <option key={l} value={l}>
                        {LAYOUT_LABEL[l]}
                      </option>
                    ))}
                  </select>
                </span>
                <div class="srcs">
                  {(it.sources ?? []).map((s) => (
                    <span key={s} class={`tag${s.startsWith("T") ? " t" : ""}`}>
                      {s}
                    </span>
                  ))}
                </div>
                <div>
                  {isData && (
                    <div class="note j">
                      <b>数字由程序读取</b>：{it.layout === "chart" ? "图表" : "表格"}直接取自材料表格，模型不转抄数字。
                    </div>
                  )}
                  {gaps.map((g, k) => (
                    <div class="note o" key={k} style={{ marginTop: isData ? "6px" : 0 }}>
                      <b>材料缺口</b>：{g.text}
                    </div>
                  ))}
                </div>
                <div class="row-actions">
                  <button class="ib" aria-label="上移" onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button class="ib" aria-label="下移" onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button class="ib" aria-label="删除" onClick={() => setItems(story.items.filter((_, k) => k !== i))} disabled={story.items.length <= 2}>
                    ×
                  </button>
                </div>
              </div>
            </Fragment>
          );
        })}
        <button class="add-row" onClick={() => setItems([...story.items, { id: "new", title: "新的一页：写下这一页的观点", layout: "bullets" }])}>
          ＋ 新增一页
        </button>
      </div>

      <footer class="signoff">
        <div class="summary">
          <span>
            <b>{story.items.length}</b> 页
          </span>
          <span class="vr" />
          <span>
            引用 <b>{new Set(story.items.flatMap((x) => x.sources ?? [])).size}</b> 处材料
          </span>
          {story.gaps.length > 0 && (
            <>
              <span class="vr" />
              <span style={{ color: "var(--ochre)" }}>{story.gaps.length} 处材料缺口</span>
            </>
          )}
          <span class="vr hide-sm" />
          <span class="muted hide-sm">{isOffline() ? "离线演示 · 不花额度" : storyCost > 0 ? `故事线已用 ${fmtCU(storyCost)} CU` : ""}</span>
        </div>
        {error && <span class="err-line">{error}</span>}
        <label class="cb2" title="成稿后再请 AI 逐页对照材料核查文字：矛盾、编造的事实、算错的数字">
          <input type="checkbox" checked={verify} onChange={(e) => onVerify((e.target as HTMLInputElement).checked)} />
          成稿后 AI 核验全稿
        </label>
        <button class="btn ghost" onClick={onRegenerate} disabled={busy}>
          重新生成
        </button>
        <button class="btn stamp lg" onClick={onConfirm} disabled={busy || story.items.length < 2}>
          {busy ? "正在成稿…" : "确认，开始成稿"}
          <span class="cost">{fmtRange(est)}</span>
        </button>
      </footer>
    </main>
  );
}
