// Persistence on Anna APS (storage.*). Single values are capped at 256 KiB by the host
// (docs/spike.md #7); we keep each value well under 200 KB.
import type { BriefParams, Deck, Slide, Storyline } from "../deck/types";
import type { FactIssue } from "../ai/factcheck";
import { call, getRuntime } from "../sdk/anna";

export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export const hostKV: KV = {
  async get<T>(key: string) {
    const r = await call<{ value: T; exists: boolean }>("storage", "get", { key });
    return r?.exists === false ? null : (r?.value ?? null);
  },
  async set(key, value) {
    await call("storage", "set", { key, value });
  },
  async delete(key) {
    await call("storage", "delete", { key }).catch(() => undefined);
  },
};

export function memoryKV(): KV {
  const m = new Map<string, string>();
  return {
    async get<T>(key: string) {
      const v = m.get(key);
      return v == null ? null : (JSON.parse(v) as T);
    },
    async set(key, value) {
      m.set(key, JSON.stringify(value));
    },
    async delete(key) {
      m.delete(key);
    },
  };
}

export interface DeckRecord {
  deck: Deck;
  storyline?: Storyline;
  brief: BriefParams;
  materialText: string;
  /** CU spent on this deck (sum of quotaConsumed). */
  cost: number;
  /** Open AI fact-check findings (null = never checked). */
  issues?: FactIssue[] | null;
}
export interface DeckSummary {
  id: string;
  title: string;
  theme: Deck["theme"];
  pages: number;
  updatedAt: number;
  cost: number;
}
export interface Snapshot {
  slideId: string;
  slide: Slide;
  at: number;
}

const MAX_VALUE = 200_000;
const MAX_DECKS = 30;
const MAX_SNAPS = 10;
const kIndex = "decks:index";
const kDeck = (id: string) => `deck:${id}`;
const kSnaps = (id: string) => `deck:${id}:snaps`;

export class DeckRepo {
  constructor(private readonly kv: KV) {}

  async list(): Promise<DeckSummary[]> {
    return (await this.kv.get<DeckSummary[]>(kIndex)) ?? [];
  }

  async load(id: string): Promise<DeckRecord | null> {
    return this.kv.get<DeckRecord>(kDeck(id));
  }

  async save(rec: DeckRecord): Promise<void> {
    const size = new TextEncoder().encode(JSON.stringify(rec)).length; // the host limit is in bytes; CJK is 3 bytes/char
    if (size > MAX_VALUE) throw new Error(`稿件过大（${Math.round(size / 1024)} KB），请精简材料后再保存`);
    await this.kv.set(kDeck(rec.deck.id), rec);
    const idx = (await this.list()).filter((d) => d.id !== rec.deck.id);
    idx.unshift({ id: rec.deck.id, title: rec.deck.title, theme: rec.deck.theme, pages: rec.deck.slides.length, updatedAt: rec.deck.updatedAt, cost: rec.cost });
    const keep = idx.slice(0, MAX_DECKS);
    for (const d of idx.slice(MAX_DECKS)) await this.remove(d.id, false);
    await this.kv.set(kIndex, keep);
  }

  /** Delete a deck and everything that belongs to it (snapshots, exported file). */
  async remove(id: string, updateIndex = true): Promise<void> {
    await this.kv.delete(kDeck(id));
    await this.kv.delete(kSnaps(id));
    if (getRuntime()) await call("files", "delete", { path: `exports/${id}.pptx` }).catch(() => undefined);
    if (updateIndex) await this.kv.set(kIndex, (await this.list()).filter((d) => d.id !== id));
  }

  async snapshots(id: string): Promise<Snapshot[]> {
    return (await this.kv.get<Snapshot[]>(kSnaps(id))) ?? [];
  }

  async pushSnapshot(id: string, slide: Slide): Promise<Snapshot[]> {
    const list = [{ slideId: slide.id, slide, at: Date.now() }, ...(await this.snapshots(id))].slice(0, MAX_SNAPS);
    await this.kv.set(kSnaps(id), list);
    return list;
  }

  async popSnapshot(id: string, slideId: string): Promise<Snapshot | null> {
    const list = await this.snapshots(id);
    const k = list.findIndex((s) => s.slideId === slideId);
    if (k < 0) return null;
    const [snap] = list.splice(k, 1);
    await this.kv.set(kSnaps(id), list);
    return snap;
  }
}
