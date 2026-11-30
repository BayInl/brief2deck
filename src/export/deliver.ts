// Export a deck and hand the file to the user.
// Primary path (verified on staging, docs/spike.md #2): files.upload_init → PUT → finalize → files.download
// (the host page triggers the download, so iframe sandbox tokens don't matter).
// Outside Anna (standalone preview) we fall back to a Blob download.
import type { Deck } from "../deck/types";
import type { BuiltDeck } from "../ui/build";
import { exportPptx } from "./pptx";
import { downloadViaBlob, downloadViaFiles, safeFilename } from "../delivery/download";
import { getRuntime } from "../sdk/anna";

export type DeliverStage = "building" | "uploading" | "done";

export async function deliverPptx(deck: Deck, built: BuiltDeck, onStage?: (s: DeliverStage) => void): Promise<{ bytes: number; via: "files" | "blob" }> {
  onStage?.("building");
  const bytes = await exportPptx({ deck, built: built.slides });
  const filename = safeFilename(deck.title || "汇报");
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
