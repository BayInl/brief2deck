// Export a deck and hand the file to the user.
// Primary path (verified on staging, docs/spike.md #2): files.upload_init → PUT → finalize → files.download
// (the host page triggers the download, so iframe sandbox tokens don't matter).
// Outside Anna (standalone preview) we fall back to a Blob download.
import type { Deck, Material } from "../deck/types";
import type { BuiltDeck } from "../ui/build";
import { exportPptx } from "./pptx";
import { downloadViaBlob, downloadViaFiles } from "../delivery/download";
import { getRuntime } from "../sdk/anna";

export type DeliverStage = "building" | "uploading" | "done";

const FALLBACK_NAME = "汇报成稿";
/** Characters illegal in Windows / macOS file names, plus control characters. */
// eslint-disable-next-line no-control-regex
const BAD_NAME = /[\\/:*?"<>|\u0000-\u001F\u007F-\u009F]/g;

/** `${deck.title}.pptx`, sanitized: illegal characters stripped, trimmed, ≤ 60 characters, fallback "汇报成稿.pptx". */
export function deckFilename(title: string | undefined): string {
  const clean = (title ?? "").replace(BAD_NAME, "").replace(/\s+/g, " ").trim();
  const base = [...clean].slice(0, 60).join("").trim().replace(/[.\s]+$/, "");
  return `${base || FALLBACK_NAME}.pptx`;
}

export async function deliverPptx(deck: Deck, built: BuiltDeck, onStage?: (s: DeliverStage) => void, material?: Material): Promise<{ bytes: number; via: "files" | "blob" }> {
  onStage?.("building");
  const bytes = await exportPptx({ deck, built: built.slides, material });
  const filename = deckFilename(deck.title);
  if (!getRuntime()) {
    downloadViaBlob(bytes, filename);
    onStage?.("done");
    return { bytes: bytes.byteLength, via: "blob" };
  }
  onStage?.("uploading");
  // One object per deck: re-exports overwrite it, so storage does not grow with every click.
  await downloadViaFiles(`exports/${deck.id}.pptx`, bytes, filename);
  onStage?.("done");
  return { bytes: bytes.byteLength, via: "files" };
}
