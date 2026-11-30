// App orchestration: ① brief → ② storyline → ③ editor, plus library, autosave and snapshots.
import type * as preact from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { BriefParams, Deck, Slide, Storyline as Story } from "../deck/types";
import { DEFAULT_BRIEF } from "../deck/types";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import { deckFrom, generateDeck, generateStoryline, rewriteSlide } from "../ai/pipeline";
import { normalizeSlide } from "../ai/normalize";
import { applyFix, factcheckDeck, type FactIssue } from "../ai/factcheck";
import { toHostError } from "../sdk/anna";
import type { DeckSummary, Snapshot } from "../store/repo";
import { boot, connected, spent } from "./state";
import { getLlm, getRepo } from "./services";
import { Topbar } from "./Topbar";
import { Brief } from "./Brief";
import { Storyline } from "./Storyline";
import { Editor } from "./Editor";
import { DebugDock } from "./DebugDock";

type Screen = 1 | 2 | 3;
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
  const [storyCost, setStoryCost] = useState(0);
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
  const abort = useRef<AbortController | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const deckCost = useRef(0);

  useEffect(() => {
    void boot().then(() => getRepo().list().then(setLibrary).catch(() => undefined));
  }, []);

  // ── persistence ────────────────────────────────────────────────────────────
  const issuesRef = useRef<FactIssue[] | null>(null);
  issuesRef.current = issues;
  const persist = (d: Deck, s: Story | null = story, iss: FactIssue[] | null = issuesRef.current) => {
    if (sample) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      try {
        await getRepo().save({ deck: d, storyline: s ?? undefined, brief, materialText, cost: deckCost.current, issues: iss });
        setLibrary(await getRepo().list());
      } catch (e) {
        setError(friendly(e));
      }
    }, 800);
  };
  const updateDeck = (d: Deck) => {
    setDeck(d);
    persist(d);
  };

  // ── ① → ② ─────────────────────────────────────────────────────────────────
  async function makeStoryline() {
    setError("");
    setBusy("story");
    spent.value = 0;
    deckCost.current = 0;
    abort.current = new AbortController();
    try {
      const r = await generateStoryline(getLlm(), brief, material, abort.current.signal);
      setStory(r.storyline);
      setStoryCost(r.cost);
      deckCost.current += r.cost;
      setSample(false);
      setScreen(2);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy("");
    }
  }

  // ── ② → ③ (streamed) ──────────────────────────────────────────────────────
  async function makeDeck() {
    if (!story) return;
    setError("");
    setBusy("deck");
    setSample(false);
    const id = newId();
    // Placeholders from the storyline so the editor can show titles while pages stream in.
    const placeholders: Slide[] = story.items.map((it, k) => normalizeSlide({ layout: it.layout === "cover" ? "cover" : "bullets", title: it.title, points: [{ head: it.intent || it.title }] }, it, material, k));
    let current = deckFrom(story, brief, placeholders, id);
    const flags = story.items.map(() => false);
    setDeck(current);
    setReady([...flags]);
    setIssues(null);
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
            current = { ...current, slides: current.slides.map((x, j) => (j === k ? s : x)), updatedAt: Date.now() };
            flags[k] = true;
            setDeck(current);
            setReady([...flags]);
            setPartial(null);
          },
          onPartial: (index, text) => setPartial({ index, text }),
        },
        abort.current.signal,
      );
      deckCost.current += r.cost;
      ok = true;
      if (r.filled.length) setError(`有 ${r.filled.length} 页 AI 没有写完，已用故事线内容占位，可以点"AI 重写本页"补全。`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy("");
      setPartial(null);
      setReady(current.slides.map(() => true));
      persist(current, story, null);
    }
    if (ok && verify) await runFactcheck(current);
  }

  // ── AI fact check ─────────────────────────────────────────────────────────
  async function runFactcheck(d: Deck) {
    setChecking(true);
    try {
      const r = await factcheckDeck(getLlm(), brief, material, d);
      deckCost.current += r.cost;
      setIssues(r.issues);
      persist(d, story, r.issues);
    } catch (e) {
      setError(`核验没有完成：${friendly(e)}`);
    } finally {
      setChecking(false);
    }
  }
  async function applyIssue(issue: FactIssue) {
    if (!deck) return;
    const k = deck.slides.findIndex((s) => s.id === issue.slideId);
    const fixed = k >= 0 ? applyFix(deck.slides[k], issue) : null;
    const rest = (issues ?? []).filter((i) => i.id !== issue.id);
    setIssues(rest);
    issuesRef.current = rest;
    if (fixed) await onSlide(k, fixed, true);
    else persist(deck, story, rest);
  }
  function ignoreIssue(issue: FactIssue) {
    if (!deck) return;
    const rest = (issues ?? []).filter((i) => i.id !== issue.id);
    setIssues(rest);
    persist(deck, story, rest);
  }

  // ── editor actions ─────────────────────────────────────────────────────────
  async function onSlide(index: number, s: Slide, snapshot = false) {
    if (!deck) return;
    if (snapshot && !sample) setSnaps(await getRepo().pushSnapshot(deck.id, deck.slides[index]));
    updateDeck({ ...deck, slides: deck.slides.map((x, k) => (k === index ? s : x)), updatedAt: Date.now() });
  }
  async function onRewrite(index: number, instruction: string) {
    if (!deck) return;
    setError("");
    try {
      if (!sample) setSnaps(await getRepo().pushSnapshot(deck.id, deck.slides[index]));
      const r = await rewriteSlide(getLlm(), brief, material, deck, index, instruction);
      deckCost.current += r.cost;
      updateDeck({ ...deck, slides: deck.slides.map((x, k) => (k === index ? r.slide : x)), updatedAt: Date.now() });
    } catch (e) {
      setError(friendly(e));
    }
  }
  async function onUndo(index: number) {
    if (!deck) return;
    const snap = await getRepo().popSnapshot(deck.id, deck.slides[index].id);
    setSnaps(await getRepo().snapshots(deck.id));
    if (snap) updateDeck({ ...deck, slides: deck.slides.map((x, k) => (k === index ? snap.slide : x)), updatedAt: Date.now() });
  }

  // ── library / sample ───────────────────────────────────────────────────────
  function openSample() {
    setSample(true);
    setMaterialText(SAMPLE_MATERIAL);
    const d = sampleDeck();
    setDeck({ ...d, theme: brief.theme });
    setReady(d.slides.map(() => true));
    setStory(null);
    setIssues(null);
    spent.value = 0;
    setError("");
    setScreen(3);
  }
  async function openDeck(id: string) {
    const rec = await getRepo().load(id);
    setShowLib(false);
    if (!rec) return;
    setSample(false);
    setBrief(rec.brief);
    setMaterialText(rec.materialText);
    setStory(rec.storyline ?? null);
    setDeck(rec.deck);
    setReady(rec.deck.slides.map(() => true));
    setIssues(rec.issues ?? null);
    deckCost.current = rec.cost;
    spent.value = rec.cost;
    setSnaps(await getRepo().snapshots(id));
    setError("");
    setScreen(3);
  }
  async function removeDeck(id: string) {
    await getRepo().remove(id);
    setLibrary(await getRepo().list());
    if (deck?.id === id) {
      setDeck(null);
      setScreen(1);
    }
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
          <Brief brief={brief} materialText={materialText} material={material} busy={busy === "story"} error={error} onBrief={setBrief} onMaterial={setMaterialText} onGenerate={makeStoryline} onOpenSample={openSample} />
        </>
      )}
      {screen === 2 && story && (
        <>
          {topbar()}
          <Storyline brief={brief} material={material} story={story} storyCost={storyCost} verify={verify} onVerify={setVerify} busy={!!busy} error={error} onStory={setStory} onRegenerate={makeStoryline} onConfirm={makeDeck} />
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
          issues={issues}
          checking={checking}
          onFactcheck={() => deck && void runFactcheck(deck)}
          onApplyIssue={(i) => void applyIssue(i)}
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
