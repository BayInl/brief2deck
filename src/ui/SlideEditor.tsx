// Field-level editing for one slide (property panel). Pure: emits a new Slide on every change.
import type { ChartSlide, Material, Slide } from "../deck/types";
import { tryResolve } from "../deck/dataref";

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function Field({ label, value, onChange, multiline, max, placeholder }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; max?: number; placeholder?: string }) {
  const n = [...value].length;
  return (
    <label class="ef">
      <span class="ef-l">
        {label}
        {max && <i class={n > max ? "over" : ""}>{n}/{max}</i>}
      </span>
      {multiline ? (
        <textarea class="input" rows={3} value={value} placeholder={placeholder} onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)} />
      ) : (
        <input class="input" value={value} placeholder={placeholder} onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
      )}
    </label>
  );
}

export function SlideEditor({ slide, material, onChange }: { slide: Slide; material: Material; onChange: (s: Slide) => void }) {
  const set = (patch: Partial<Slide>) => onChange({ ...slide, ...patch } as Slide);
  return (
    <div class="ed">
      <Field label="标题（观点句）" value={slide.title} max={24} onChange={(v) => set({ title: v })} />
      {slide.layout === "cover" && (
        <>
          {slide.variant !== "closing" && <Field label="小标题" value={slide.kicker ?? ""} max={16} onChange={(v) => set({ kicker: v } as Partial<Slide>)} />}
          <Field label="副标题" value={slide.subtitle ?? ""} max={40} multiline onChange={(v) => set({ subtitle: v } as Partial<Slide>)} />
          {slide.variant === "closing" && (
            <>
              <Field label="回顾要点（每行一条）" value={(slide.points ?? []).join("\n")} multiline onChange={(v) => set({ points: lines(v).length ? lines(v) : undefined } as Partial<Slide>)} />
              <Field label="需要的支持 / 待决策（每行一条）" value={(slide.asks ?? []).join("\n")} multiline onChange={(v) => set({ asks: lines(v).length ? lines(v) : undefined } as Partial<Slide>)} />
            </>
          )}
        </>
      )}
      {slide.layout === "bullets" &&
        slide.points.map((p, i) => (
          <div class="ed-group" key={i}>
            <Field label={`要点 ${i + 1}`} value={p.head} max={22} onChange={(v) => set({ points: slide.points.map((x, k) => (k === i ? { ...x, head: v } : x)) } as Partial<Slide>)} />
            <Field label="论据" value={p.body ?? ""} max={40} onChange={(v) => set({ points: slide.points.map((x, k) => (k === i ? { ...x, body: v || undefined } : x)) } as Partial<Slide>)} />
          </div>
        ))}
      {slide.layout === "stats" &&
        slide.stats.map((st, i) => (
          <div class="ed-group ed-row" key={i}>
            <Field label={`数字 ${i + 1}`} value={st.value} onChange={(v) => set({ stats: slide.stats.map((x, k) => (k === i ? { ...x, value: v } : x)) } as Partial<Slide>)} />
            <Field label="单位" value={st.unit ?? ""} onChange={(v) => set({ stats: slide.stats.map((x, k) => (k === i ? { ...x, unit: v || undefined } : x)) } as Partial<Slide>)} />
            <Field label="标签" value={st.label} max={10} onChange={(v) => set({ stats: slide.stats.map((x, k) => (k === i ? { ...x, label: v } : x)) } as Partial<Slide>)} />
            <Field label="说明" value={st.caption ?? ""} max={30} onChange={(v) => set({ stats: slide.stats.map((x, k) => (k === i ? { ...x, caption: v || undefined } : x)) } as Partial<Slide>)} />
          </div>
        ))}
      {slide.layout === "compare" &&
        (["left", "right"] as const).map((side) => (
          <div class="ed-group" key={side}>
            <div class="ed-row">
              <Field label={side === "left" ? "左侧标题" : "右侧标题"} value={slide[side].head} max={8} onChange={(v) => set({ [side]: { ...slide[side], head: v } } as Partial<Slide>)} />
              <Field label="标签" value={slide[side].tag ?? ""} onChange={(v) => set({ [side]: { ...slide[side], tag: v || undefined } } as Partial<Slide>)} />
            </div>
            <Field label="条目（每行一条）" value={slide[side].items.join("\n")} multiline onChange={(v) => set({ [side]: { ...slide[side], items: lines(v) } } as Partial<Slide>)} />
          </div>
        ))}
      {slide.layout === "chart" && <ChartFields slide={slide} material={material} onChange={onChange} />}
      {slide.layout === "table" && (
        <label class="ef">
          <span class="ef-l">强调的行</span>
          <select class="input" value={slide.highlight ?? ""} onChange={(e) => set({ highlight: (e.target as HTMLSelectElement).value || undefined } as Partial<Slide>)}>
            <option value="">不强调</option>
            {(tryResolve(slide.data, material.tables)?.categories ?? []).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      <Field label="讲稿备注" value={slide.notes ?? ""} max={80} multiline onChange={(v) => set({ notes: v || undefined })} />
    </div>
  );
}

function ChartFields({ slide, material, onChange }: { slide: ChartSlide; material: Material; onChange: (s: Slide) => void }) {
  const cats = tryResolve(slide.chart.data, material.tables)?.categories ?? [];
  const setChart = (patch: Partial<ChartSlide["chart"]>) => onChange({ ...slide, chart: { ...slide.chart, ...patch } });
  const tk = slide.takeaway ?? { label: "", value: "" };
  return (
    <>
      <div class="ed-row">
        <label class="ef">
          <span class="ef-l">图表类型</span>
          <select class="input" value={slide.chart.type} onChange={(e) => setChart({ type: (e.target as HTMLSelectElement).value as ChartSlide["chart"]["type"] })}>
            <option value="bar">柱状图</option>
            <option value="line">折线图</option>
            <option value="pie">饼图</option>
          </select>
        </label>
        <label class="ef">
          <span class="ef-l">强调</span>
          <select class="input" value={slide.chart.highlight ?? ""} onChange={(e) => setChart({ highlight: (e.target as HTMLSelectElement).value || undefined })}>
            <option value="">不强调</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <div class="ed-group">
        <Field label="结论数字" value={tk.value} onChange={(v) => onChange({ ...slide, takeaway: v || tk.label ? { ...tk, value: v } : undefined })} />
        <Field label="结论标签" value={tk.label} max={10} onChange={(v) => onChange({ ...slide, takeaway: { ...tk, label: v } })} />
        <Field label="结论说明" value={tk.text ?? ""} max={30} onChange={(v) => onChange({ ...slide, takeaway: { ...tk, text: v || undefined } })} />
      </div>
    </>
  );
}
