// Supabase Storage uploads for chat attachments.
// Falls back to base64 data URLs when Storage is unavailable so the app
// keeps working before the space-media migration is applied.
import { supabase, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/integrations/supabase/client";
import { validateUserFile } from "./fileValidation";

const BUCKET = "space-media";

function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() || "file";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "file";
}

function randomId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Upload outcome. `rejected` (safety validation refused the bytes) must never
 * be mistaken for `storage` (bucket unreachable): only the second one may fall
 * back to an inline base64 copy in the message row.
 */
export type UploadResult =
  | { ok: true; url: string }
  | { ok: false; reason: "rejected"; error: string }
  | { ok: false; reason: "storage" };

/**
 * Supabase Storage object upload over raw XHR instead of the JS client.
 * Same REST call the client makes (`POST /storage/v1/object/<bucket>/<path>`,
 * same headers) — but XHR, unlike fetch, reports upload bytes, which is the
 * whole point: callers get a live 0→100% progress bar for big videos.
 */
function uploadObject(
  path: string,
  blob: Blob,
  contentType: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ ok: true } | { ok: false }> {
  return new Promise((resolve) => {
    try {
      const base = (SUPABASE_URL || "").replace(/\/+$/, "");
      const key = SUPABASE_PUBLISHABLE_KEY;
      if (!base || !key) {
        resolve({ ok: false });
        return;
      }
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${base}/storage/v1/object/${BUCKET}/${path}`);
      // Mirror the supabase client's header rules: new-style opaque keys
      // drop Authorization (see createSupabaseFetch), old JWT keys keep it.
      const isNewKey = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
      xhr.setRequestHeader("apikey", key);
      if (!isNewKey) xhr.setRequestHeader("Authorization", `Bearer ${key}`);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.setRequestHeader("x-upsert", "false");
      if (onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) onProgress(event.loaded, event.total);
        };
      }
      xhr.onload = () => resolve({ ok: xhr.status >= 200 && xhr.status < 300 });
      xhr.onerror = () => resolve({ ok: false });
      xhr.ontimeout = () => resolve({ ok: false });
      xhr.send(blob);
    } catch {
      resolve({ ok: false });
    }
  });
}

/** 0→100 for a transfer, never dividing by zero. */
export function uploadPercent(loaded: number, size: number): number {
  if (size <= 0) return 100;
  return Math.min(100, Math.floor((loaded / size) * 100));
}

/**
 * Uploads a blob to the space-media bucket. Returns the public URL, or a
 * reason when it could not be stored.
 *
 * Defense in depth: the file is re-validated here (extension + MIME +
 * magic bytes) and stored with the CANONICAL mime — never the raw
 * client-claimed content type — so a renamed .exe can't be served back as
 * image/png, and HTML/SVG can't be stored at all.
 */
export async function uploadAttachment(
  spaceCode: string,
  blob: Blob,
  fileName: string,
  mimeType: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<UploadResult> {
  try {
    const verdict = await validateUserFile(blob, fileName, mimeType);
    if (!verdict.ok) return { ok: false, reason: "rejected", error: verdict.error };
    const safeCode = spaceCode.replace(/[^0-9a-zA-Z-]/g, "") || "shared";
    const path = `${safeCode}/${randomId()}-${sanitizeFileName(verdict.safeName)}`;
    const up = await uploadObject(path, blob, verdict.mime, onProgress);
    if (!up.ok) return { ok: false, reason: "storage" };
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    if (!data.publicUrl) return { ok: false, reason: "storage" };
    return { ok: true, url: data.publicUrl };
  } catch {
    return { ok: false, reason: "storage" };
  }
}

/**
 * Decode a data: URL to a Blob WITHOUT fetch(). fetch() on data: URLs is
 * checked against CSP connect-src and can be blocked by browser/extension
 * privacy settings — atob/decodeURIComponent never leave the page, so an
 * inline (offline-fallback) message always saves.
 */
function decodeDataUrl(dataUrl: string): Blob | null {
  const comma = dataUrl.indexOf(",");
  if (comma < 5) return null; // no "data:...,payload" shape
  const header = dataUrl.slice(5, comma); // strip the "data:" prefix
  const payload = dataUrl.slice(comma + 1);
  const mime = header.split(";")[0] || "application/octet-stream";
  try {
    if (/;base64/i.test(header)) {
      // Forgiving base64: strip whitespace, restore missing padding.
      let b64 = payload.replace(/\s+/g, "");
      b64 += "=".repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(payload)], { type: mime });
  } catch {
    return null;
  }
}

/**
 * MIME declared by a `data:` URL header, or null when the string isn't one.
 * Used to trust the payload over the picker's claim after the composer
 * re-encodes an image (big photos become JPEG regardless of their extension).
 */
export function dataUrlMimeType(dataUrl: string): string | null {
  if (!dataUrl.startsWith("data:")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 5) return null;
  return dataUrl.slice(5, comma).split(";")[0]?.trim().toLowerCase() || null;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  if (dataUrl.startsWith("data:")) {
    const local = decodeDataUrl(dataUrl);
    if (local) return local;
    // Corrupt base64 — let fetch() take a shot at it before giving up.
  }
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    return null;
  }
}

function sanitizeDownloadName(name: string, fallback: string): string {
  const clean = (name || "").split(/[\\/]/).pop()?.trim() || fallback;
  return clean.slice(0, 120) || fallback;
}

/**
 * Canonical extension per MIME — only types we can name with confidence.
 * Unknown MIMEs (application/octet-stream, office flavours we don't list)
 * are deliberately absent: an unsure guess must never rename a file.
 */
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/heic": ".heic",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/wav": ".wav",
  "audio/ogg": ".ogg",
  "audio/webm": ".webm",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/json": ".json",
  "application/msword": ".doc",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "text/plain": ".txt",
  "text/csv": ".csv",
  "text/html": ".html",
  "text/markdown": ".md",
};

/** Spelling aliases so `.jpeg` never gets "corrected" to `.jpg`. */
const EXT_ALIASES: Record<string, string> = { ".jpeg": ".jpg" };

/**
 * Make a download's name match the bytes actually being saved.
 *
 * The composer re-encodes large photos to JPEG while keeping the picked
 * file's name, so `holiday.png` can arrive as JPEG bytes — and hand it to
 * a strict viewer (or Windows) it opens blank. Names without any extension
 * (`heymamaey-file-1712…`) save as extensionless files the OS can't open
 * by double-click. Both are fixed from the MIME we already trust; an
 * unknown MIME or matching extension leaves the name untouched.
 */
export function fixDownloadName(name: string, mime: string | null): string {
  const clean = name || "";
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 ? clean.slice(dot).toLowerCase() : "";
  const mimeKey = mime ? (mime.split(";")[0] ?? "").trim().toLowerCase() : "";
  const wanted = mimeKey ? EXT_BY_MIME[mimeKey] : undefined;
  if (!wanted) return clean; // unsure about the type — never rename
  if (!ext) return clean + wanted; // extensionless → give it the right one
  const normalized = EXT_ALIASES[ext] ?? ext;
  return normalized === wanted ? clean : clean.slice(0, dot) + wanted;
}

/** Reported when a "successful" transfer actually carried no bytes. */
const EMPTY_DOWNLOAD_ERROR =
  "That file came back with 0 bytes — it may not have finished uploading. Ask for it to be re-sent.";

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = fileName;
  // Required for Firefox + mobile browsers.
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke after the browser has picked up the download.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

/**
 * True only on phones / Capacitor native app. Desktop browsers (Windows,
 * macOS, Linux — like the screenshot's Windows Share sheet) must NEVER use
 * navigator.share: it pops a share dialog instead of saving to Downloads.
 */
function shouldUseShareSheet(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  try {
    const ua = navigator.userAgent || "";
    // Capacitor native app (Android WebView) — UA can look desktop-ish.
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      ?.Capacitor;
    if (typeof cap?.isNativePlatform === "function" && cap.isNativePlatform()) return true;
    // Real mobile devices only.
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    if (navigator.maxTouchPoints > 2 && /Mobile/i.test(ua)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/**
 * Fetch a remote file's bytes with one retry: transient network blips are
 * the most common reason a save falls back to "opened in a new tab", while
 * 4xx (object pruned/gone) never heals and fails fast with the real status.
 */
async function fetchBytes(url: string, attempts = 2): Promise<Response> {
  let lastErr: unknown = new Error("Download failed");
  for (let i = 0; i < attempts; i++) {
    let res: Response;
    try {
      res = await fetch(url, { mode: "cors" });
    } catch (e) {
      lastErr = e; // network / CORS — worth one retry
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 600));
      continue;
    }
    if (res.ok) return res;
    const statusErr = new Error(`Download failed (HTTP ${res.status})`) as Error & {
      status?: number;
    };
    statusErr.status = res.status;
    if (res.status >= 400 && res.status < 500) throw statusErr; // permanent
    lastErr = statusErr; // 5xx — retry
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 600));
  }
  throw lastErr;
}

/**
 * Saves a remote (Supabase Storage) or inline data: URL to the device's
 * local storage (Downloads folder on desktop, Downloads/Gallery on phones).
 *
 * Why this exists: a plain `<a href="<supabase-url>" download>` does NOT
 * save cross-origin files — browsers ignore the `download` attribute for a
 * different origin and just navigate/open the Supabase URL. Fetching the
 * bytes first and downloading a same-origin blob URL forces a real save.
 *
 * Works on desktop + mobile browsers with zero native plugins. Desktop
 * always uses a direct blob download (saves to Downloads). Only phones /
 * the Capacitor native app use the Web Share sheet (Save to Files/Photos).
 */
export async function saveAttachmentToDevice(
  url: string,
  fileName: string,
): Promise<{ ok: boolean; shared?: boolean; error?: string }> {
  if (typeof window === "undefined" || !url) return { ok: false, error: "No file URL" };
  const safeName = sanitizeDownloadName(fileName, `space-file-${Date.now()}`);

  try {
    // Inline base64 payloads (offline fallback): decode locally — fetch()
    // on data: URLs is CSP/privacy-blockable, which made this branch (the
    // most self-contained one!) the one that failed for users.
    if (url.startsWith("data:")) {
      const blob = await dataUrlToBlob(url);
      if (!blob) {
        return { ok: false, error: "This file's data is damaged — ask for it to be re-sent" };
      }
      // Never report "Saved" for a zero-byte file — the user would only
      // discover the empty download later, with no clue why.
      if (blob.size === 0) return { ok: false, error: EMPTY_DOWNLOAD_ERROR };
      const mime = dataUrlMimeType(url) || blob.type || null;
      triggerBlobDownload(blob, fixDownloadName(safeName, mime));
      return { ok: true };
    }

    // Blob URLs created locally (P2P transfers, voice-note previews).
    if (url.startsWith("blob:")) {
      const blob = await dataUrlToBlob(url);
      if (blob && blob.size > 0) {
        triggerBlobDownload(blob, fixDownloadName(safeName, blob.type || null));
        return { ok: true };
      }
      // The blob died with the page/session that created it — there is
      // nothing to recover (and downloading a 0-byte stub helps no one).
      return { ok: false, error: "This file's local copy expired — ask for it to be re-sent" };
    }

    // Remote Supabase Storage URL: fetch bytes (bucket is CORS-enabled),
    // then save as a same-origin blob so the browser honours the filename.
    const res = await fetchBytes(url);
    const blob = await res.blob();
    // A 200 with an empty body means the object was pruned mid-flight or the
    // upload never finished — say so instead of writing an empty file.
    if (blob.size === 0) return { ok: false, error: EMPTY_DOWNLOAD_ERROR };

    // The bytes decide the extension: a photo re-encoded to JPEG on the way
    // in must not be saved under its old .png/.heic name, and a file with no
    // extension at all needs one the OS can open.
    const mime =
      (res.headers.get("content-type") || blob.type || "").split(";")[0]?.trim().toLowerCase() ||
      null;
    const finalName = fixDownloadName(safeName, mime);

    // On phones only, prefer the system share sheet so the user can
    // explicitly "Save to Files / Photos". Desktop skips this entirely —
    // navigator.share on Windows opens a Share dialog (your screenshot)
    // instead of saving to Downloads.
    if (shouldUseShareSheet()) {
      try {
        const nav = navigator as Navigator & {
          canShare?: (data: { files?: File[] }) => boolean;
          share?: (data: { files?: File[]; title?: string }) => Promise<void>;
        };
        const file = new File([blob], finalName, {
          type: blob.type || "application/octet-stream",
        });
        if (typeof nav.canShare === "function" && typeof nav.share === "function") {
          try {
            if (nav.canShare({ files: [file] })) {
              await nav.share({ files: [file], title: safeName });
              return { ok: true, shared: true };
            }
          } catch (shareErr) {
            // User dismissed the sheet = treat as done, don't error out.
            if (shareErr instanceof DOMException && shareErr.name === "AbortError") {
              return { ok: true, shared: true };
            }
            // Otherwise fall through to the anchor download below.
          }
        }
      } catch {
        /* share sheet unavailable — use anchor download */
      }
    }

    triggerBlobDownload(blob, finalName);
    return { ok: true };
  } catch (err) {
    // The object itself is gone (pruned / expired): say so instead of
    // pretending a save happened.
    const status = (err as { status?: number } | null)?.status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return {
        ok: false,
        error:
          status === 404 ? "This file is no longer available" : `Download failed (HTTP ${status})`,
      };
    }
    // Supabase Storage honours ?download=<filename> (Content-Disposition:
    // attachment) on a plain navigation — which works cross-origin even
    // when fetch() is blocked — turning the old "opened in a new tab,
    // right-click to save" dead-end into an actual save.
    if (/\/storage\/v1\//.test(url)) {
      try {
        const sep = url.includes("?") ? "&" : "?";
        window.open(
          `${url}${sep}download=${encodeURIComponent(safeName)}`,
          "_blank",
          "noopener,noreferrer",
        );
        return { ok: true };
      } catch {
        /* fall through to the generic fallback below */
      }
    }
    // Last resort: open the URL so the user can long-press / right-click save.
    try {
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Download failed",
    };
  }
}
