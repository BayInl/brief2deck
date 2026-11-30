// App orchestration: ① brief → ② storyline → ③ editor, plus library, autosave and snapshots.
import type * as preact from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { BriefParams, Deck, Slide, Storyline as Story } from "../deck/types";
import { DEFAULT_BRIEF } from "../deck/types";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import { mockSlides } from "../ai/mock";
import { deckFrom, generateDeck, generateStoryline, rewriteSlide, type StoryPeek } from "../ai/pipeline";
import { normalizeSlide } from "../ai/normalize";
import { applyFix, factcheckDeck, type FactIssue } from "../ai/factcheck";
import { toHostError } from "../sdk/anna";
import type { DeckSummary, Snapshot } from "../store/repo";
import { bill, boot, connected, resetBill, spent } from "./state";
import { storyCostOf, storyKey } from "./logic";
import { getLlm, getRepo } from "./services";
import { Topbar } from "./Topbar";
import { Brief } from "./Brief";
import { Storyline } from "./Storyline";
import { Editor } from "./Editor";
import { DebugDock } from "./DebugDock";
import { applyPageOp, type PageOp } from "./logic";
export type { PageOp };

type Screen = 1 | 2 | 3;
const newSlideId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
/** A blank, editable page (no numbers, so nothing to verify). */
const blankSlide = (): Slide => ({
  id: newSlideId(),
  layout: "bullets",
  style: "cards",
  title: "新的一页：在右侧写下这一页的观点",
  points: [
    { head: "要点一", body: "在右侧「文字」里修改" },
    { head: "要点二", body: "也可以点「AI 重写本页」" },
  ],
  notes: "",
});
const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function friendly(e: unknown): string {
  const he = toHostError(e);
  const s = `${he.code} ${he.message}`;
  if (/aborted/.test(s)) return "已停止生成。";
  if (/QUOTA|quota/.test(s)) return "额度不足：请减少页数或精简材料后重试。";
  if (/no_host/.test(s)) return "未连接到 Anna，请在 Anna 中打开本应用。";
  if (/rate|RATE|429/.test(s)) return "请求太频繁，请稍后再试。";
  return `出错了：${he.message}`;
}

export function App() {
  const [screen, setScreen] = useState<Screen>(1);
  const [brief, setBrief] = useState<BriefParams>(DEFAULT_BRIEF);
  const [materialText, setMaterialText] = useState("");
  const material = useMemo(() => parseMaterial(materialText), [materialText]);
  const [story, setStory] = useState<Story | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [ready, setReady] = useState<boolean[]>([]);
  const [partial, setPartial] = useState<{ index: number; text: string } | null>(null);
  const [busy, setBusy] = useState<"" | "story" | "deck">("");
  const [error, setError] = useState("");
  const [sample, setSample] = useState(false);
  const [library, setLibrary] = useState<DeckSummary[]>([]);
  const [showLib, setShowLib] = useState(false);
  const [snaps, setSnaps] = useState<Snapshot[]>([]);
  const [verify, setVerify] = useState(true);
  const [issues, setIssues] = useState<FactIssue[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [peek, setPeek] = useState<(StoryPeek & { t0: number }) | null>(null);
  const abort = useRef<AbortController | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  /** storyKey() of the last storyline run: same key = regenerate (the bill accumulates), new key = brand-new deck. */
  const lastStoryKey = useRef<string | null>(null);
  /** AI rewrites in flight (they charge the current deck, so switching decks waits for them). */
  const rewritingRef = useRef(0);

  useEffect(() => {
    void boot().then(() => getRepo().list().then(setLibrary).catch(() => undefined));
  }, []);

  // ── persistence ────────────────────────────────────────────────────────────
  // Everything async reads the *latest* state from refs (never a closure captured before an `await`),
  // so edits made while a generation / fact-check / rewrite is running are never overwritten.
  const issuesRef = useRef<FactIssue[] | null>(null);
  issuesRef.current = issues;
  const deckRef = useRef<Deck | null>(null);
  const storyRef = useRef<Story | null>(null);
  storyRef.current = story;
  const briefRef = useRef(brief);
  briefRef.current = brief;
  const textRef = useRef(materialText);
  textRef.current = materialText;
  const sampleRef = useRef(sample);
  sampleRef.current = sample;
  const pending = useRef(false);

  async function saveNow() {
    window.clearTimeout(saveTimer.current);
    pending.current = false;
    const d = deckRef.current;
    if (!d || sampleRef.current) return;
    try {
      await getRepo().save({ deck: d, storyline: storyRef.current ?? undefined, brief: briefRef.current, materialText: textRef.current, cost: spent.peek(), issues: issuesRef.current });
      setLibrary(await getRepo().list());
    } catch (e) {
      setError(friendly(e));
    }
  }
  const persist = () => {
    if (sampleRef.current) return;
    window.clearTimeout(saveTimer.current);
    pending.current = true;
    saveTimer.current = window.setTimeout(() => void saveNow(), 800);
  };
  /** The one way to change the deck: updates the ref first so concurrent writers always see the newest version. */
  const commitDeck = (d: Deck | null, save = true) => {
    deckRef.current = d;
    setDeck(d);
    if (save && d) persist();
  };
  const updateDeck = (d: Deck) => commitDeck(d);
  const flushPending = async () => {
    if (pending.current) await saveNow();
  };

  // ── ① → ② ─────────────────────────────────────────────────────────────────
  async function makeStoryline() {
    setError("");
    setBusy("story");
    // Save the open deck with its own total before this run's calls are billed.
    await flushPending();
    // CU meter: a brand-new deck (material or brief changed since the last storyline) starts from 0;
    // regenerating for the same material / brief accumulates (also on top of a reopened deck's saved total).
    const key = storyKey(brief, materialText);
    if (key !== lastStoryKey.current || bill.peek().kind === "sample") resetBill();
    lastStoryKey.current = key;
    abort.current = new AbortController();
    try {
      const t0 = Date.now();
      setPeek({ items: [], t0 });
      const r = await generateStoryline(getLlm(), brief, material, abort.current.signal, (pk) => setPeek({ ...pk, t0 }));
      setStory(r.storyline);
      setSample(false);
      setScreen(2);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy("");
      setPeek(null);
    }
  }

  // ── ② → ③ (streamed) ──────────────────────────────────────────────────────
  async function makeDeck() {
    if (!story) return;
    setError("");
    setBusy("deck");
    setSample(false);
    sampleRef.current = false;
    await flushPending();
    const id = newId();
    // Placeholders from the storyline so the editor can show titles while pages stream in.
    const placeholders: Slide[] = story.items.map((it, k) => normalizeSlide({ layout: it.layout === "cover" ? "cover" : "bullets", title: it.title, points: [{ head: it.intent || it.title }] }, it, material, k));
    const flags = story.items.map(() => false);
    commitDeck(deckFrom(story, brief, placeholders, id), false);
    setReady([...flags]);
    setIssues(null);
    issuesRef.current = null;
    setSnaps([]);
    setScreen(3);
    abort.current = new AbortController();
    let ok = false;
    try {
      const r = await generateDeck(
        getLlm(),
        brief,
        material,
        story,
        {
          onSlide: (k, s) => {
            const cur = deckRef.current;
            if (!cur || cur.id !== id) return;
            // Merge into the live deck (the user may have edited or re-themed meanwhile); match by slide id.
            const at = cur.slides.some((x) => x.id === s.id) ? cur.slides.findIndex((x) => x.id === s.id) : k;
            commitDeck({ ...cur, slides: cur.slides.map((x, j) => (j === at ? s : x)), updatedAt: Date.now() }, false);
            flags[k] = true;
            setReady([...flags]);
            setPartial(null);
          },
          onPartial: (index, text) => setPartial({ index, text }),
        },
        abort.current.signal,
      );
      ok = true;
      if (r.filled.length) setError(`有 ${r.filled.length} 页 AI 没有写完，已用故事线内容占位，可以点"AI 重写本页"补全。`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy("");
      setPartial(null);
      const cur = deckRef.current;
      if (cur && cur.id === id) {
        setReady(cur.slides.map(() => true));
        persist();
      }
    }
    const cur = deckRef.current;
    if (ok && verify && cur && cur.id === id) await runFactcheck(cur);
  }

  // ── AI fact check ─────────────────────────────────────────────────────────
  async function runFactcheck(d: Deck) {
    setChecking(true);
    try {
      const r = await factcheckDeck(getLlm(), brief, material, deckRef.current?.id === d.id ? deckRef.current : d);
      // The user may have switched to another deck meanwhile: then these issues belong to nobody.
      if (deckRef.current?.id === d.id) {
        setIssues(r.issues);
        issuesRef.current = r.issues;
        persist();
      }
    } catch (e) {
      setError(`核验没有完成：${friendly(e)}`);
    } finally {
      setChecking(false);
    }
  }
  async function applyIssue(issue: FactIssue) {
    const d = deckRef.current;
    if (!d) return;
    const k = d.slides.findIndex((x) => x.id === issue.slideId);
    const fixed = k >= 0 ? applyFix(d.slides[k], issue) : null;
    const rest = (issuesRef.current ?? []).filter((i) => i.id !== issue.id);
    setIssues(rest);
    issuesRef.current = rest;
    if (fixed) await onSlide(k, fixed, true);
    else persist();
  }
  function ignoreIssue(issue: FactIssue) {
    const rest = (issuesRef.current ?? []).filter((i) => i.id !== issue.id);
    setIssues(rest);
    issuesRef.current = rest;
    persist();
  }

  // ── editor actions ─────────────────────────────────────────────────────────
  async function onSlide(index: number, s: Slide, snapshot = false) {
    const d0 = deckRef.current;
    if (!d0) return;
    if (snapshot && !sampleRef.current) {
      const snaps = await getRepo().pushSnapshot(d0.id, d0.slides[index]);
      if (deckRef.current?.id === d0.id) setSnaps(snaps);
    }
    const d = deckRef.current;
    if (!d || d.id !== d0.id) return;
    updateDeck({ ...d, slides: d.slides.map((x, k) => (k === index ? s : x)), updatedAt: Date.now() });
  }
  async function onRewrite(index: number, instruction: string) {
    const d0 = deckRef.current;
    if (!d0) return;
    setError("");
    rewritingRef.current++;
    try {
      if (!sampleRef.current) {
        const snaps = await getRepo().pushSnapshot(d0.id, d0.slides[index]);
        if (deckRef.current?.id === d0.id) setSnaps(snaps);
      }
      const r = await rewriteSlide(getLlm(), brief, material, d0, index, instruction);
      const d = deckRef.current;
      if (!d || d.id !== d0.id) return;
      updateDeck({ ...d, slides: d.slides.map((x) => (x.id === r.slide.id ? r.slide : x)), updatedAt: Date.now() });
    } catch (e) {
      setError(friendly(e));
    } finally {
      rewritingRef.current--;
    }
  }
  async function onUndo(index: number) {
    const d0 = deckRef.current;
    if (!d0) return;
    const snap = await getRepo().popSnapshot(d0.id, d0.slides[index].id);
    const snaps = await getRepo().snapshots(d0.id);
    const d = deckRef.current;
    if (!d || d.id !== d0.id) return;
    setSnaps(snaps);
    if (snap) updateDeck({ ...d, slides: d.slides.map((x) => (x.id === snap.slide.id ? snap.slide : x)), updatedAt: Date.now() });
  }

  // ── page management (0 CU) ────────────────────────────────────────────────
  /** Move / duplicate / delete / insert / restore a page; returns the index to select afterwards. */
  function onPages(op: PageOp): number {
    const d = deckRef.current;
    if (!d || busy === "deck") return op.k;
    const { slides: sl, sel } = applyPageOp(d.slides, op, { newId: newSlideId, blank: blankSlide });
    if (sl === d.slides) return sel;
    commitDeck({ ...d, slides: sl, updatedAt: Date.now() });
    setReady(sl.map(() => true));
    return sel;
  }

  // ── library / sample ───────────────────────────────────────────────────────
  function openSample() {
    if (busy || checking || rewritingRef.current) return;
    void flushPending();
    setSample(true);
    sampleRef.current = true;
    setMaterialText(SAMPLE_MATERIAL);
    // The showcase deck: the same pages the offline pipeline produces (list / cards / timeline bullets,
    // gap placeholder, 总结与请求 closing, first-person notes).
    const base = sampleDeck();
    const slides = mockSlides().map((x) => (x.layout === "cover" && x.variant !== "closing" ? { ...x, kicker: "复盘汇报 · 销售运营部" } : x));
    const d = { ...base, slides };
    commitDeck({ ...d, theme: brief.theme }, false);
    setSnaps([]);
    setReady(d.slides.map(() => true));
    setStory(null);
    setIssues(null);
    resetBill("sample");
    lastStoryKey.current = null;
    setError("");
    setScreen(3);
  }
  async function openDeck(id: string) {
    setShowLib(false);
    if (busy || checking || rewritingRef.current) {
      setError("正在生成、核验或重写中，请等它结束（或先点停止）再打开其他稿件。");
      return;
    }
    await flushPending();
    const rec = await getRepo().load(id);
    if (!rec) return;
    setSample(false);
    sampleRef.current = false;
    setBrief(rec.brief);
    setMaterialText(rec.materialText);
    setStory(rec.storyline ?? null);
    commitDeck(rec.deck, false);
    setReady(rec.deck.slides.map(() => true));
    setIssues(rec.issues ?? null);
    // Reopened: only the saved total is known (individual calls are not stored).
    resetBill("saved", rec.cost);
    lastStoryKey.current = storyKey(rec.brief, rec.materialText);
    setSnaps(await getRepo().snapshots(id));
    setError("");
    setScreen(3);
  }
  async function removeDeck(id: string) {
    if (deckRef.current?.id === id) {
      if (busy || checking || rewritingRef.current) {
        setError("这份稿件正在生成、核验或重写，请先停止再删除。");
        return;
      }
      window.clearTimeout(saveTimer.current); // never let a pending autosave resurrect it
      pending.current = false;
      commitDeck(null, false);
      resetBill();
      lastStoryKey.current = null;
      setScreen(1);
    }
    await getRepo().remove(id);
    setLibrary(await getRepo().list());
  }

  const reachable: Screen[] = [1, ...(story ? [2 as Screen] : []), ...(deck ? [3 as Screen] : [])];
  const topbar = (actions?: preact.ComponentChildren) => (
    <Topbar step={screen} reachable={busy ? [] : reachable} onStep={setScreen} onLibrary={() => setShowLib(true)} libraryCount={library.length}>
      {actions}
    </Topbar>
  );

  return (
    <div class="app">
      {screen === 1 && (
        <>
          {topbar()}
          <Brief brief={brief} materialText={materialText} material={material} busy={busy === "story"} error={error} onBrief={setBrief} onMaterial={setMaterialText} onGenerate={makeStoryline} onOpenSample={openSample} peek={peek} onStop={() => abort.current?.abort()} />
        </>
      )}
      {screen === 2 && story && (
        <>
          {topbar()}
          <Storyline brief={brief} material={material} story={story} storyCost={storyCostOf(bill.value)} verify={verify} onVerify={setVerify} busy={!!busy} error={error} onStory={setStory} onRegenerate={makeStoryline} onConfirm={makeDeck} />
        </>
      )}
      {screen === 3 && deck && (
        <Editor
          deck={deck}
          material={material}
          brief={brief}
          ready={ready}
          generating={busy === "deck"}
          partial={partial}
          sample={sample}
          error={error}
          snapCount={(sid) => snaps.filter((s) => s.slideId === sid).length}
          onDeck={updateDeck}
          onSlide={onSlide}
          onRewrite={onRewrite}
          onUndo={onUndo}
          onStop={() => abort.current?.abort()}
          onPages={onPages}
          issues={issues}
          checking={checking}
          onFactcheck={() => deckRef.current && void runFactcheck(deckRef.current)}
          onApplyIssue={applyIssue}
          onIgnoreIssue={ignoreIssue}
          renderTopbar={(a) => topbar(a)}
        />
      )}
      {__ANNA_DEBUG__ && <DebugDock />}
      {showLib && (
        <>
          <div class="drawer-back" onClick={() => setShowLib(false)} />
          <div class="drawer" role="dialog" aria-modal="true" aria-label="我的稿件">
            <h3>
              我的稿件
              <button class="btn ghost sm" onClick={() => setShowLib(false)}>
                关闭
              </button>
            </h3>
            <div class="items scroll">
              {library.length === 0 && <p class="empty-note">还没有保存的稿件。{connected.value === false ? "（离线演示模式不会长期保存）" : ""}</p>}
              {library.map((d) => (
                <div class="it" key={d.id}>
                  <button class="link-btn" style={{ textAlign: "left" }} onClick={() => void openDeck(d.id)}>
                    <b>{d.title}</b>
                    <br />
                    <small>
                      {d.pages} 页 · {new Date(d.updatedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} · 已用 {d.cost.toFixed(2)} CU
                    </small>
                  </button>
                  <button class="btn ghost sm" aria-label={`删除 ${d.title}`} onClick={() => void removeDeck(d.id)}>
                    删除
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
