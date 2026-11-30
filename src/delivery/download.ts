import { call, HostError } from "../sdk/anna";

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** Strip characters that are illegal in Windows / macOS file names. */
export function safeFilename(name: string, ext = ".pptx"): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "deck";
  return base.endsWith(ext) ? base : base + ext;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const dataUrl: string = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

export type UploadInfo = { path: string; putHost: string; etag?: string; size: number };

/** files.upload_init → PUT to presigned R2 URL → files.upload_finalize. */
export async function uploadToFiles(path: string, bytes: Uint8Array, contentType: string): Promise<UploadInfo> {
  const init = await call<{ put_url: string; headers?: Record<string, string> }>("files", "upload_init", {
    path,
    content_type: contentType,
    size: bytes.byteLength,
  });
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = contentType;
  const putHost = new URL(init.put_url).host;
  let resp: Response;
  try {
    resp = await fetch(init.put_url, { method: "PUT", headers, body: bytes as BodyInit });
  } catch (e) {
    throw new HostError("put_blocked", `上传被浏览器拦截（可能是 CSP connect-src 未放行 ${putHost}）: ${String(e)}`, { putHost });
  }
  if (!resp.ok) throw new HostError("put_failed", `上传失败 HTTP ${resp.status}`, { putHost });
  const etag = resp.headers.get("ETag") ?? undefined;
  await call("files", "upload_finalize", { path, size_bytes: bytes.byteLength, ...(etag ? { etag } : {}) });
  return { path, putHost, etag, size: bytes.byteLength };
}

/** Path A: host-mediated save. Works regardless of iframe sandbox tokens. */
export async function downloadViaFiles(path: string, bytes: Uint8Array, filename: string, mime = PPTX_MIME) {
  const up = await uploadToFiles(path, bytes, mime);
  await call("files", "download", { path, filename });
  return up;
}

/** Path B: plain Blob + <a download>. Only works if the sandbox allows downloads. */
export function downloadViaBlob(bytes: Uint8Array, filename: string, mime = PPTX_MIME): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Path C: host-side upload, returns a presigned link the user can copy. */
export async function linkViaUploadInline(bytes: Uint8Array, filename: string, mime = PPTX_MIME): Promise<string> {
  const content_b64 = await blobToBase64(new Blob([bytes as BlobPart], { type: mime }));
  const res = await call<{ download_url: string }>("upload", "inline", {
    filename,
    mime_type: mime,
    content_b64,
    purpose: "user_artifact",
  });
  return res.download_url;
}
