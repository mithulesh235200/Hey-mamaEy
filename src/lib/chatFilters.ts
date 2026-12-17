// WhatsApp-style chat list filters: All / Unread / Photos / Links.
//
// One pass over the message list builds three sets of space ids (unread,
// photos, links) instead of scanning per space, so filtering a long list
// stays O(messages) total. The chosen filter persists in localStorage
// (`heymamaey.chatfilter.v1`, following the heymamaey.* convention so the
// duress vault sweeps it with everything else).

import type { Message, Space } from "./heymama";
import { t } from "./i18n";
import { isGameControl } from "./games";
import { isDrawGuessControl } from "./drawGuess";

export type ChatFilterId = "all" | "unread" | "photos" | "links";

export const CHAT_FILTERS: { id: ChatFilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "photos", label: "Photos" },
  { id: "links", label: "Links" },
];

const STORAGE_KEY = "heymamaey.chatfilter.v1";

/** SSR-safe + tolerant of junk values: anything unknown means "all". */
export function loadChatFilter(): ChatFilterId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === "unread" || raw === "photos" || raw === "links" ? raw : "all";
  } catch {
    return "all";
  }
}

export function saveChatFilter(filter: ChatFilterId): void {
  try {
    localStorage.setItem(STORAGE_KEY, filter);
  } catch {
    /* storage blocked — filter just won't survive reloads */
  }
}

export function chatFilterLabel(filter: ChatFilterId): string {
  // Resolved at call time so the active app language applies (main screens
  // are re-rendered after the language switch reloads the page).
  return t(`f.${filter}`);
}

export type FilterIndex = {
  unread: Set<string>;
  photos: Set<string>;
  links: Set<string>;
};

/** Matches http(s):// or www. at a word boundary. */
const LINK_RE = /\b(?:https?:\/\/|www\.)\S+/i;

function isPhoto(m: Message): boolean {
  if (m.kind === "image") return true;
  if (m.kind === "file") return (m.mimeType ?? "").startsWith("image/");
  if (m.kind === "p2p_file") return (m.p2pMimeType ?? "").startsWith("image/");
  return false;
}

function isLink(m: Message): boolean {
  if (m.kind !== "text" || !m.text) return false;
  // Encrypted payloads are opaque — never match a URL pattern inside them.
  if (m.locked || m.text.startsWith("__enc1__.")) return false;
  return LINK_RE.test(m.text);
}

/**
 * Single pass over all messages → space ids that are unread / contain
 * photos / contain links. Unread mirrors getUnreadCount's rule exactly:
 * someone else's message newer than this space's last-read timestamp.
 */
export function buildFilterIndex(
  messages: Message[],
  userId: string,
  readTimestamps: Record<string, number>,
): FilterIndex {
  const index: FilterIndex = { unread: new Set(), photos: new Set(), links: new Set() };
  const unreadCounts = new Map<string, number>();

  for (const m of messages) {
    if (isPhoto(m)) index.photos.add(m.spaceId);
    if (isLink(m)) index.links.add(m.spaceId);
    // Hidden control messages (game moves, round results) never count as
    // unread — mirrors getUnreadCount's rule exactly.
    if (
      m.authorId !== userId &&
      m.createdAt > (readTimestamps[m.spaceId] ?? 0) &&
      !isGameControl(m.text) &&
      !isDrawGuessControl(m.text)
    ) {
      unreadCounts.set(m.spaceId, (unreadCounts.get(m.spaceId) ?? 0) + 1);
    }
  }
  for (const [spaceId, count] of unreadCounts) {
    if (count > 0) index.unread.add(spaceId);
  }
  return index;
}

export function spacePassesFilter(
  spaceId: string,
  filter: ChatFilterId,
  index: FilterIndex,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "unread":
      return index.unread.has(spaceId);
    case "photos":
      return index.photos.has(spaceId);
    case "links":
      return index.links.has(spaceId);
  }
}

/** Per-filter match counts for the chips (computed on the pre-filter list). */
export function filterCounts(spaces: Space[], index: FilterIndex): Record<ChatFilterId, number> {
  const counts: Record<ChatFilterId, number> = {
    all: spaces.length,
    unread: 0,
    photos: 0,
    links: 0,
  };
  for (const s of spaces) {
    if (index.unread.has(s.id)) counts.unread++;
    if (index.photos.has(s.id)) counts.photos++;
    if (index.links.has(s.id)) counts.links++;
  }
  return counts;
}
