/**
 * Chat export files (gap #11) — the export is IMPORTABLE.
 *
 * A file is JSON with two halves:
 *   - `lines`: the pretty, human-readable transcript (same lines the old
 *     .txt export printed — open the file in Notepad and it still reads
 *     like a chat log)
 *   - `messages`: the raw message data needed to put the chat back
 *     (ids, authors, dates, reactions, locations, photo links…)
 *
 * `parseChatExport` validates + sanitizes on the way in (never trusts a
 * picked file), exactly like accessKey's parseBackupInput: it returns
 * {ok:false, error} instead of throwing.
 *
 * Type-only import from heymama: no runtime cycle (heymama never imports
 * this module — ChatPanel drives both).
 */

import type { Message } from "./heymama";

const CHAT_EXPORT_FORMAT = "heymamaey-chat-export";
const CHAT_EXPORT_VERSION = 1;

/** Inline (data:) payloads bigger than this are dropped, matching the
 *  offline snapshot's 150 KB rule — a chat file must stay small. */
const MAX_INLINE_DATA_URL = 150_000;
/** Sanity cap: a picked file can claim millions of rows. */
const MAX_MESSAGES = 20_000;

const KINDS = new Set(["text", "image", "video", "audio", "file", "location", "p2p_file"]);

/** Keep hosted (http) media links verbatim; keep tiny inline payloads;
 *  drop fat data: URLs (the message still shows, just without the blob). */
function keepDataUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  if (value.startsWith("data:")) {
    return value.length <= MAX_INLINE_DATA_URL ? value : undefined;
  }
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  return undefined;
}

function keepString(value: unknown, max = 2000): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

function keepNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function keepReactions(value: unknown): NonNullable<Message["reactions"]> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: NonNullable<Message["reactions"]> = {};
  for (const [emoji, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as { count?: unknown; mine?: unknown; users?: unknown };
    const count = typeof entry.count === "number" ? entry.count : 0;
    if (count <= 0) continue;
    // Reactor ids travel with the export so "see who reacted" works on an
    // imported chat too; older exports simply have no `users`.
    const users = Array.isArray(entry.users)
      ? entry.users.filter((u): u is string => typeof u === "string")
      : [];
    out[emoji] = { count, mine: entry.mine === true, users };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function serializeMessage(m: Message): Record<string, unknown> {
  return {
    id: m.id,
    spaceId: m.spaceId,
    authorId: m.authorId,
    authorName: m.authorName,
    kind: m.kind,
    text: m.text ?? null,
    dataUrl: keepDataUrl(m.dataUrl) ?? null,
    fileName: m.fileName ?? null,
    fileSize: keepNumber(m.fileSize) ?? null,
    mimeType: m.mimeType ?? null,
    forwarded: Boolean(m.forwarded),
    createdAt: m.createdAt,
    latitude: keepNumber(m.latitude) ?? null,
    longitude: keepNumber(m.longitude) ?? null,
    locationName: m.locationName ?? null,
    threadParentId: m.threadParentId ?? null,
    replyToId: m.replyToId ?? null,
    locked: Boolean(m.locked),
    sig: m.sig ?? null,
    reactions: m.reactions ?? null,
    p2pTransferId: m.p2pTransferId ?? null,
    p2pFileName: m.p2pFileName ?? null,
    p2pFileSize: keepNumber(m.p2pFileSize) ?? null,
    p2pMimeType: m.p2pMimeType ?? null,
  };
}

/** Build the downloadable file (one JSON document, pretty-printed so the
 *  `lines` half stays readable in any editor). */
export function buildChatExport(
  space: { code: string; name: string },
  lines: string[],
  messages: Message[],
): string {
  return JSON.stringify(
    {
      format: CHAT_EXPORT_FORMAT,
      version: CHAT_EXPORT_VERSION,
      space: { code: space.code, name: space.name },
      exportedAt: Date.now(),
      lines,
      messages: messages.map(serializeMessage),
    },
    null,
    2,
  );
}

function sanitizeMessage(raw: unknown, index: number): Message | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r["id"] === "string" && r["id"] ? r["id"] : `import-${index}`;
  const kind = typeof r["kind"] === "string" && KINDS.has(r["kind"]) ? r["kind"] : "text";
  const createdAt = keepNumber(r["createdAt"]);
  if (createdAt === undefined) return null; // no date = unplaceable in the timeline
  const text = keepString(r["text"], 20_000);
  // A message with neither text nor media has nothing to show.
  if (!text && !keepDataUrl(r["dataUrl"]) && kind !== "location" && kind !== "p2p_file") {
    return null;
  }
  const msg: Message = {
    id,
    // Remapped to the open chat by importChatMessages — the file's value
    // only survives as a fallback for validation.
    spaceId: typeof r["spaceId"] === "string" ? r["spaceId"] : "",
    authorId: typeof r["authorId"] === "string" ? r["authorId"] : "",
    authorName: keepString(r["authorName"], 80) ?? "Member",
    kind: kind as Message["kind"],
    createdAt,
  };
  if (text) msg.text = text;
  const dataUrl = keepDataUrl(r["dataUrl"]);
  if (dataUrl) msg.dataUrl = dataUrl;
  const fileName = keepString(r["fileName"], 200);
  if (fileName) msg.fileName = fileName;
  const fileSize = keepNumber(r["fileSize"]);
  if (fileSize !== undefined) msg.fileSize = fileSize;
  const mimeType = keepString(r["mimeType"], 120);
  if (mimeType) msg.mimeType = mimeType;
  if (r["forwarded"] === true) msg.forwarded = true;
  const lat = keepNumber(r["latitude"]);
  const lng = keepNumber(r["longitude"]);
  if (lat !== undefined) msg.latitude = lat;
  if (lng !== undefined) msg.longitude = lng;
  const locationName = keepString(r["locationName"], 200);
  if (locationName) msg.locationName = locationName;
  const threadParentId = keepString(r["threadParentId"], 80);
  if (threadParentId) msg.threadParentId = threadParentId;
  const replyToId = keepString(r["replyToId"], 80);
  if (replyToId) msg.replyToId = replyToId;
  if (r["locked"] === true) msg.locked = true;
  const sig = keepString(r["sig"], 500);
  if (sig) msg.sig = sig;
  const reactions = keepReactions(r["reactions"]);
  if (reactions) msg.reactions = reactions;
  const p2pTransferId = keepString(r["p2pTransferId"], 120);
  if (p2pTransferId) msg.p2pTransferId = p2pTransferId;
  const p2pFileName = keepString(r["p2pFileName"], 200);
  if (p2pFileName) msg.p2pFileName = p2pFileName;
  const p2pFileSize = keepNumber(r["p2pFileSize"]);
  if (p2pFileSize !== undefined) msg.p2pFileSize = p2pFileSize;
  const p2pMimeType = keepString(r["p2pMimeType"], 120);
  if (p2pMimeType) msg.p2pMimeType = p2pMimeType;
  return msg;
}

type ChatImportResult =
  | { ok: true; spaceCode: string; spaceName: string; messages: Message[] }
  | { ok: false; error: string };

/** Parse + validate a picked file. Never throws — mirrors parseBackupInput. */
export function parseChatExport(text: string): ChatImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not JSON." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "That file is not a chat export." };
  }
  const file = data as Record<string, unknown>;
  if (file["format"] !== CHAT_EXPORT_FORMAT) {
    return { ok: false, error: "That file is not a HeyMamaEy chat export." };
  }
  if (file["version"] !== CHAT_EXPORT_VERSION) {
    return { ok: false, error: "This export was made by a newer version of the app." };
  }
  const rows = file["messages"];
  if (!Array.isArray(rows)) {
    return { ok: false, error: "The file has no messages." };
  }
  const spaceRaw = (file["space"] ?? {}) as Record<string, unknown>;
  const spaceCode = typeof spaceRaw["code"] === "string" ? spaceRaw["code"] : "";
  const spaceName = typeof spaceRaw["name"] === "string" ? spaceRaw["name"] : "";

  const seen = new Set<string>();
  const messages: Message[] = [];
  for (let i = 0; i < rows.length && messages.length < MAX_MESSAGES; i++) {
    const msg = sanitizeMessage(rows[i], i);
    if (!msg || seen.has(msg.id)) continue;
    seen.add(msg.id);
    messages.push(msg);
  }
  if (messages.length === 0) {
    return { ok: false, error: "No importable messages found in the file." };
  }
  messages.sort((a, b) => a.createdAt - b.createdAt);
  return { ok: true, spaceCode, spaceName, messages };
}
