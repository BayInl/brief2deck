// App-wide reactive state (Preact signals).
import { computed, signal } from "@preact/signals";
import { call, connect } from "../sdk/anna";
import { quality, type Quality } from "../ai/models";
import { hostKV } from "../store/repo";
import { addEntry, billTotal, EMPTY_BILL, type Bill, type BillEntry } from "./logic";

export const connected = signal<boolean | null>(null); // null = connecting
export const balance = signal<number | null>(null);
/** The current deck's CU bill (calls collected from the LLM ledger; App decides when a new bill starts). */
export const bill = signal<Bill>(EMPTY_BILL);
/** CU spent on the current deck (sum of _meta.quotaConsumed) — always derived from the bill, never set directly. */
export const spent = computed(() => billTotal(bill.value));

export function resetBill(kind: Bill["kind"] = "live", base = 0): void {
  bill.value = { kind, base, entries: [] };
}
export function recordBill(e: BillEntry): void {
  bill.value = addEntry(bill.value, e);
}

export async function refreshBalance(): Promise<void> {
  const cat = await call<{ quota?: { remainingCU?: number } }>("llm", "catalog", {}).catch(() => null);
  if (cat?.quota?.remainingCU != null) balance.value = Math.round(cat.quota.remainingCU * 100) / 100;
}

export async function boot(): Promise<void> {
  const anna = await connect();
  connected.value = !!anna;
  if (!anna) return;
  await call("window", "set_title", { title: "汇报成稿 Brief2Deck" }).catch(() => 0);
  await refreshBalance();
  const prefs = await hostKV.get<{ quality?: Quality }>("prefs").catch(() => null);
  if (prefs?.quality === "standard" || prefs?.quality === "saver") quality.value = prefs.quality;
}

export function setQuality(q: Quality): void {
  quality.value = q;
  if (connected.value) void hostKV.set("prefs", { quality: q }).catch(() => undefined);
}
