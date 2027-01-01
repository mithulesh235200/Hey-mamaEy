import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { clearRoomPassword } from "./roomCrypto";
import { clearDrafts } from "./drafts";
import { clearRecentEmojis } from "./recentEmojis";
import { clearQuickReplies } from "./quickReplies";
import { clearReminders } from "./reminders";
import { clearChatTones } from "./chatTones";
import { clearChatColors } from "./chatColors";
import { clearMentionOnly, forgetMentionOnly } from "./mentionOnly";
import { clearScheduled } from "./scheduled";
import { clearContactPhotos } from "./contactPhotos";
import { clearProfilePhotos } from "./profilePhotos";
import { clearProfileAbouts } from "./profileAbout";
import { clearBroadcastLog } from "./broadcastLists";
import { clearSelfSpace } from "./selfSpace";
import { clearLiveShares } from "./liveLocation";
import { clearMeetBlocklist } from "./meet";
import { clearAwayMessage, ensureAwayWatcher } from "./awayMessage";
import { isGameControl } from "./games";
import { isDrawGuessControl } from "./drawGuess";

export type MediaKind = "text" | "image" | "video" | "audio" | "file" | "location" | "p2p_file";

export type Message = {
  id: string;
  spaceId: string;
  authorId: string;
  authorName: string;
  kind: MediaKind;
  text?: string;
  dataUrl?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  forwarded?: boolean;
  editedAt?: number;
  isRead?: boolean;
  readAt?: number;
  /** Ids of devices that received this message (drives the ✓✓ tick). */
  deliveredBy?: string[];
  latitude?: number;
  longitude?: number;
  locationName?: string;
  threadParentId?: string;
  /**
   * Server-backed relation: id of the message this one replies to
   * (`messages.reply_to` column). Legacy messages carry their quote as a
   * `> Replying to @...` text prefix instead — see MessageBubble.
   */
  replyToId?: string;
  /**
   * Legacy fallback: `threadParentId` was parsed from the old trailing
   * `\n__thread__:<id>` text marker rather than the `thread_parent_id`
   * column. Edits of such messages must re-emit the marker or the relation
   * would be lost with the old text.
   */
  threadFromMarker?: boolean;
  p2pTransferId?: string;
  p2pFileName?: string;
  p2pFileSize?: number;
  p2pMimeType?: string;
  createdAt: number;
  /** True when the payload is E2E-encrypted but could not be decrypted (missing/wrong room password). */
  locked?: boolean;
  /** True for offline-queued messages waiting to be sent on reconnect. */
  queued?: boolean;
  /** Identity signature over the wire payload (Phase 2). Absent on legacy messages. */
  sig?: string;
  /**
   * Signature check: true = verified author, false = INVALID (possible
   * impersonation), null/undefined = unverifiable (legacy unsigned or no key).
   */
  verified?: boolean | null;
  /**
   * Server-backed reactions: emoji -> { count, mine, users }. Synced across
   * devices. `users` is the list of reactor ids — it powers "see who
   * reacted"; older snapshots may not have it yet (treated as unknown).
   */
  reactions?: Record<string, { count: number; mine: boolean; users?: string[] }>;
  /**
   * View-once media: opens exactly once per viewer, then the payload is
   * erased server-side (see `consume_view_once`). Only image/video messages.
   */
  viewOnce?: boolean;
  /**
   * User ids that already opened this view-once message. Drives the
   * "Opened" state on every device — one member opening it never burns
   * another member's copy.
   */
  viewedBy?: string[];
  /**
   * Local-only copy restored from an export file (gap #11): it does not
   * exist on the server, so periodic full refreshes must never drop it.
   */
  imported?: boolean;
};

/** Per-Space auto-destruct (disappearing messages) policy. */
export type SpaceRetention = "off" | "24h" | "7d" | "30d";

export type Space = {
  id: string;
  name: string;
  code: string;
  createdAt: number;
  ownerId?: string | null;
  hasPassword?: boolean;
  isLocked?: boolean;
  isReadonly?: boolean;
  /** Host must approve new joiners before they can enter (gap #9). */
  requireApproval?: boolean;
  expiresAt?: number | null;
  /** Server-backed pin: message id pinned for the whole Space (null = none). */
  pinnedMessageId?: string | null;
  /** Server-backed auto-destruct: messages older than this are deleted. */
  retention?: SpaceRetention;
  /** Gap #13: members must wait this many seconds between sends (0 = off). */
  slowModeSeconds?: number;
};

/** A locally remembered room entry (MY ROOMS recents — codes, not ids). */
type SpaceRecent = { code: string; at: number };

type State = {
  userId: string;
  displayName: string;
  spaces: Space[];
  messages: Message[];
  activeSpaceId: string | null;
  /**
   * Message id a Global Search result asked the open chat to reveal
   * (scroll + brief highlight). Transient — cleared once handled.
   */
  jumpToMessageId: string | null;
  typingMap: Record<string, Record<string, string>>; // spaceId -> { userId: userName }
  readTimestamps: Record<string, number>; // spaceId -> lastReadTime
  hiddenMessageIds: string[]; // message IDs the user deleted for themselves only
  /** Gap J: chats this device cleared — spaceId -> clear-at message stamp. */
  clearedChats: Record<string, number>;
  /** MY ROOMS bookmarks, as space CODES (survive id churn + re-joins). */
  pinnedCodes: string[];
  /** WhatsApp-style Favourites — chats floated to the very top of the list. */
  favoriteCodes: string[];
  /** Archived chats, as space CODES — hidden from the main list. */
  archivedCodes: string[];
  /**
   * Muted chats: space CODE → expiry epoch ms. `MUTE_FOREVER` means "until
   * I turn it back on". Expired entries are pruned by `pruneExpiredMutes()`.
   */
  mutedUntil: Record<string, number>;
  /**
   * Blocked people: user ID → { at, name } snapshot. Device-local — their
   * messages disappear from every chat, they never notify, and the block
   * rides the push token row so their pushes are dropped server-side too.
   */
  blockedUsers: Record<string, { at: number; name: string }>;
  /** Chats marked "unread" by hand — badge sticks until the chat is opened. */
  unreadMarked: string[];
  /** Recently opened spaces, newest first (codes, capped locally). */
  recents: SpaceRecent[];
  ready: boolean;
  /** True when the last message sync failed (network/RPC) — drives the retry banner. */
  syncError: boolean;
};

const PREFS_KEY = "heymamaey.prefs.v2";
const READ_KEY = "heymamaey.readTimestamps.v1";
const HIDDEN_KEY = "heymamaey.hiddenForMe.v1";
const CLEARED_KEY = "heymamaey.clearedChats.v1";
const OFFLINE_SNAPSHOT_KEY = "heymamaey.offlineCache.v1";
const OUTBOX_KEY = "heymamaey.outbox.v1";
// Re-entry keys (all local, all by CODE so they survive id churn).
// Legacy: the launch-restore target ("reopen last room on start") was
// removed — the app now always opens on the space list. The key is only
// purged (hydrate + wipeStoredIdentity), never read or written.
const LAST_SPACE_KEY = "heymamaey.lastSpace";
const RECENT_SPACES_KEY = "heymamaey.recentSpaces";
const SPACE_PINS_KEY = "heymamaey.spacePins";
const FAVORITE_CHATS_KEY = "heymamaey.favoriteChats.v1";
// Archived chats — same heymamaey.* convention as the pins, so the duress
// vault sweeps it together with everything else identity-scoped.
const ARCHIVED_CHATS_KEY = "heymamaey.archivedChats.v1";
// Chat mutes with durations (8h / 1w / 1y / until turned off).
const MUTED_CHATS_KEY = "heymamaey.mutedChats.v1";
const BLOCKED_USERS_KEY = "heymamaey.blockedUsers.v1";

/**
 * Hidden marker for owner-only reports: __report__:<targetId>:<reason>.
 * Excluded from timelines, previews, unread, search, export, ↑-edit and
 * push — only the space owner's Room access panel renders them.
 */
export const REPORT_PREFIX = "__report__:";

/** A blocked person as stored locally: when it happened + name snapshot. */
type BlockedUser = { at: number; name: string };

function loadBlockedUsers(): Record<string, BlockedUser> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(BLOCKED_USERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, BlockedUser> = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!id || typeof entry !== "object" || entry === null) continue;
      const e = entry as { at?: unknown; name?: unknown };
      out[id] = {
        at: typeof e.at === "number" ? e.at : 0,
        name: typeof e.name === "string" ? e.name.slice(0, 60) : "Someone",
      };
    }
    return out;
  } catch {
    return {};
  }
}

function saveBlockedUsers(next: Record<string, BlockedUser>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BLOCKED_USERS_KEY, JSON.stringify(next));
  } catch {
    /* storage full/denied — block is best-effort */
  }
}

/** Hide this person everywhere on this device: their messages vanish from
 *  every chat, they stop notifying, and pushes from them are dropped
 *  server-side (the blocklist rides the push token row). */
export function blockUser(id: string, name: string): void {
  if (!id) return;
  const next: Record<string, BlockedUser> = {
    ...state.blockedUsers,
    [id]: { at: Date.now(), name: (name || "").trim().slice(0, 60) || "Someone" },
  };
  set({ blockedUsers: next });
  saveBlockedUsers(next);
}

/** Undo a block — their past and future messages come back. */
export function unblockUser(id: string): void {
  if (!(id in state.blockedUsers)) return;
  const next = { ...state.blockedUsers };
  delete next[id];
  set({ blockedUsers: next });
  saveBlockedUsers(next);
}

/** Is this person on the blocklist? Pass the store slice you already read
 *  (e.g. `blockedUsers` from `useChatState()`) when the caller is a memo —
 *  the extra argument is what lets the dependency array track a block flip
 *  and re-filter live (same trick as `withoutHidden`'s `clearedChats`). */
export function isUserBlocked(
  id: string | null | undefined,
  map: Record<string, BlockedUser> = state.blockedUsers,
): boolean {
  return Boolean(id && map[id]);
}

export function getBlockedUsers(): Record<string, BlockedUser> {
  return { ...state.blockedUsers };
}
// Legacy mute list: space IDs, no expiry. Migrated into the map above once
// the space list is known (see migrateLegacyMutes).
const LEGACY_MUTED_SPACES_KEY = "heymamaey.notificationMutedSpaces";
// Chats the user marked as unread by hand — the badge sticks until opened.
const UNREAD_MARKED_KEY = "heymamaey.unreadMarked.v1";
const MAX_SNAPSHOT_MESSAGES = 300;
const MAX_RECENT_SPACES = 8;
const MAX_OUTBOX_ENTRIES = 50;

/** True when the browser reports no network (web + installed PWA + WebView). */
export function isOffline(): boolean {
  try {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  } catch {
    return false;
  }
}

/** Reactive online/offline flag for banners and send behavior. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine !== false,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/* ---------- offline snapshot (open the app with no network) ---------- */

type OfflineSnapshot = { spaces: Space[]; messages: Message[]; savedAt: number };

function loadOfflineSnapshot(): OfflineSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineSnapshot>;
    if (!Array.isArray(parsed.spaces) || !Array.isArray(parsed.messages)) return null;
    return {
      spaces: parsed.spaces.filter(
        (s) => s && typeof s.id === "string" && typeof s.code === "string",
      ),
      messages: parsed.messages.filter(
        (m) => m && typeof m.id === "string" && typeof m.spaceId === "string",
      ),
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : 0,
    };
  } catch {
    return null;
  }
}

function persistOfflineSnapshot() {
  if (typeof window === "undefined") return;
  try {
    // Keep the cache small: recent messages only, and drop giant inline
    // base64 payloads (remote Supabase URLs are tiny strings — kept as-is).
    const recent = state.messages.slice(-MAX_SNAPSHOT_MESSAGES).map((m) => {
      if (m.dataUrl && m.dataUrl.startsWith("data:") && m.dataUrl.length > 150000) {
        const { dataUrl: _dropped, ...rest } = m;
        return rest;
      }
      return m;
    });
    const snapshot: OfflineSnapshot = {
      spaces: state.spaces,
      messages: recent,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    /* storage full/denied — offline cache is best-effort */
  }
}

function restoreOfflineSnapshot(): boolean {
  const snapshot = loadOfflineSnapshot();
  if (!snapshot || (snapshot.spaces.length === 0 && snapshot.messages.length === 0)) return false;
  set({
    spaces: snapshot.spaces,
    messages: filterRetained(snapshot.messages, snapshot.spaces),
    // Offline start opens the space list like any other launch (the rule-1
    // branch keeps an in-session selection when one exists).
    activeSpaceId: resolveActiveSpaceId(snapshot.spaces),
  });
  return true;
}

/**
 * Remove spaces (by code) from the persisted offline cache. Called when the
 * server rejects a room (kicked/deleted) so a stale snapshot can never
 * resurrect it on the next start — especially the offline fallback, which
 * would otherwise bring a banned room straight back.
 */
function purgeSnapshotCodes(codes: string[]) {
  if (typeof window === "undefined" || codes.length === 0) return;
  try {
    const snapshot = loadOfflineSnapshot();
    if (!snapshot) return;
    const deadIds = new Set(snapshot.spaces.filter((s) => codes.includes(s.code)).map((s) => s.id));
    if (deadIds.size === 0) return;
    window.localStorage.setItem(
      OFFLINE_SNAPSHOT_KEY,
      JSON.stringify({
        spaces: snapshot.spaces.filter((s) => !deadIds.has(s.id)),
        messages: snapshot.messages.filter((m) => !deadIds.has(m.spaceId)),
        savedAt: Date.now(),
      } satisfies OfflineSnapshot),
    );
  } catch {
    /* storage full/denied — snapshot purge is best-effort */
  }
}

/* ---------- MY ROOMS: pins, recents & last-opened space (all local) ---------- */

function loadStringList(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    return [];
  }
}

function saveStringList(key: string, values: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    /* storage full/denied — MY ROOMS is best-effort */
  }
}

function loadPinnedCodes(): string[] {
  return loadStringList(SPACE_PINS_KEY);
}

function loadFavoriteCodes(): string[] {
  return loadStringList(FAVORITE_CHATS_KEY);
}

function loadArchivedCodes(): string[] {
  return loadStringList(ARCHIVED_CHATS_KEY);
}

function loadMutedUntil(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(MUTED_CHATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [code, until] of Object.entries(parsed as Record<string, unknown>)) {
      // Expired mutes never make it back into state.
      if (typeof until === "number" && until > now) out[code] = until;
    }
    return out;
  } catch {
    return {};
  }
}

function saveMutedUntil(next: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTED_CHATS_KEY, JSON.stringify(next));
  } catch {
    /* storage full/denied — mute is best-effort */
  }
}

function loadRecents(): SpaceRecent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SPACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SpaceRecent[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const { code, at } = item as Partial<SpaceRecent>;
      if (typeof code !== "string" || !code || seen.has(code)) continue;
      seen.add(code);
      out.push({ code, at: typeof at === "number" ? at : 0 });
      if (out.length >= MAX_RECENT_SPACES) break;
    }
    return out;
  } catch {
    return [];
  }
}

function saveRecents(list: SpaceRecent[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      RECENT_SPACES_KEY,
      JSON.stringify(list.slice(0, MAX_RECENT_SPACES)),
    );
  } catch {
    /* best-effort */
  }
}

/**
 * Mark a space as freshly opened: push it to the head of recents (capped).
 * Called by every path that makes a space active (tap, create, join, deep
 * link). This deliberately does NOT influence app launch — opening the app
 * always starts on the space list, never inside a chat.
 */
function markSpaceActive(code: string) {
  if (!code) return;
  const next = [{ code, at: Date.now() }, ...state.recents.filter((r) => r.code !== code)].slice(
    0,
    MAX_RECENT_SPACES,
  );
  set({ recents: next });
  saveRecents(next);
}

/** Drop a left/killed space from pins, recents and the archive. */
function forgetSpaceCode(code: string) {
  if (!code) return;
  if (state.pinnedCodes.includes(code)) {
    const pins = state.pinnedCodes.filter((c) => c !== code);
    set({ pinnedCodes: pins });
    saveStringList(SPACE_PINS_KEY, pins);
  }
  if (state.favoriteCodes.includes(code)) {
    const favorites = state.favoriteCodes.filter((c) => c !== code);
    set({ favoriteCodes: favorites });
    saveStringList(FAVORITE_CHATS_KEY, favorites);
  }
  if (state.archivedCodes.includes(code)) {
    const archived = state.archivedCodes.filter((c) => c !== code);
    set({ archivedCodes: archived });
    saveStringList(ARCHIVED_CHATS_KEY, archived);
  }
  if (state.mutedUntil[code]) {
    const mutes = { ...state.mutedUntil };
    delete mutes[code];
    set({ mutedUntil: mutes });
    saveMutedUntil(mutes);
  }
  if (state.unreadMarked.includes(code)) {
    const remaining = state.unreadMarked.filter((c) => c !== code);
    set({ unreadMarked: remaining });
    saveStringList(UNREAD_MARKED_KEY, remaining);
  }
  // A room I left is no longer a room I want held back for mentions.
  forgetMentionOnly(code);
  if (state.recents.some((r) => r.code === code)) {
    const recents = state.recents.filter((r) => r.code !== code);
    set({ recents });
    saveRecents(recents);
  }
}

/* ---------- left-room tombstones: membership sync must not resurrect ------ */

const LEFT_CODES_KEY = "heymamaey.leftCodes.v1";
const MAX_LEFT_CODES = 100;

/**
 * Remember a room the user deliberately left (or was removed from) so the
 * membership sync never adopts it back. Cleared by an explicit join/open.
 */
function markSpaceLeft(code: string) {
  if (!code) return;
  saveStringList(
    LEFT_CODES_KEY,
    [code, ...loadStringList(LEFT_CODES_KEY).filter((c) => c !== code)].slice(0, MAX_LEFT_CODES),
  );
}

function clearSpaceLeftMark(code: string) {
  if (!code) return;
  const current = loadStringList(LEFT_CODES_KEY);
  if (!current.includes(code)) return;
  saveStringList(
    LEFT_CODES_KEY,
    current.filter((c) => c !== code),
  );
}

function isSpaceLeft(code: string): boolean {
  return loadStringList(LEFT_CODES_KEY).includes(code);
}

/**
 * The server said we were removed from this room (SPACE_USER_BANNED):
 * forget it everywhere on this device — prefs, MY ROOMS, passwords, the
 * offline cache and live state — so it disappears immediately instead of
 * waiting for the next full sync (or resurrecting from the snapshot).
 */
function dropBannedSpace(code: string) {
  if (!code) return;
  prefs.codes = prefs.codes.filter((c) => c !== code);
  savePrefs();
  forgetSpaceCode(code);
  try {
    clearRoomPassword(code);
  } catch {
    /* ignore */
  }
  markSpaceLeft(code);
  purgeSnapshotCodes([code]);
  const deadIds = new Set(state.spaces.filter((s) => s.code === code).map((s) => s.id));
  if (deadIds.size === 0) return;
  set({
    spaces: state.spaces.filter((s) => s.code !== code),
    messages: state.messages.filter((m) => !deadIds.has(m.spaceId)),
    activeSpaceId:
      state.activeSpaceId && deadIds.has(state.activeSpaceId) ? null : state.activeSpaceId,
  });
  persistOfflineSnapshot();
}

/**
 * Resolve which space a freshly-loaded list should show:
 *   1. the current selection, when it is still in the list (a mid-session
 *      sync must not kick the user out of the room they are reading);
 *   2. else null — launching the app opens the space list, NEVER a chat.
 *
 * Launch no longer restores the last-opened room (removed on request —
 * opening the app used to drop you straight into your last conversation).
 * An explicit `?space=` deep-link join still opens its room because
 * hydrate() runs it AFTER loadSpaces().
 */
function resolveActiveSpaceId(spaces: Space[]): string | null {
  if (state.activeSpaceId && spaces.some((s) => s.id === state.activeSpaceId)) {
    return state.activeSpaceId;
  }
  return null;
}

/** Pin/unpin a space in MY ROOMS. Returns true when it is pinned afterwards. */
export function togglePin(code: string): boolean {
  const pinned = state.pinnedCodes.includes(code);
  const next = pinned ? state.pinnedCodes.filter((c) => c !== code) : [...state.pinnedCodes, code];
  set({ pinnedCodes: next });
  saveStringList(SPACE_PINS_KEY, next);
  return !pinned;
}

/**
 * Favourite/unfavourite a chat (WhatsApp-style): favourites float to the
 * very top of the chat list on both desktop and mobile. Device-local like
 * pins, keyed by space CODE. Returns true when it is a favourite after.
 */
export function toggleFavorite(code: string): boolean {
  const favorite = state.favoriteCodes.includes(code);
  const next = favorite
    ? state.favoriteCodes.filter((c) => c !== code)
    : [...state.favoriteCodes, code];
  set({ favoriteCodes: next });
  saveStringList(FAVORITE_CHATS_KEY, next);
  return !favorite;
}

/**
 * Archive/unarchive a chat (WhatsApp-style). Archived chats leave the main
 * list and live behind the "Archived" row; opening one does NOT unarchive
 * it — only this toggle (or leaving the room) does. Returns true when the
 * chat is archived afterwards.
 */
export function toggleArchive(code: string): boolean {
  const archived = state.archivedCodes.includes(code);
  const next = archived
    ? state.archivedCodes.filter((c) => c !== code)
    : [...state.archivedCodes, code];
  set({ archivedCodes: next });
  saveStringList(ARCHIVED_CHATS_KEY, next);
  return !archived;
}

/**
 * Mark/unmark a chat as unread by hand (WhatsApp-style). The list badge
 * sticks until the chat is opened — markSpaceAsRead clears it. Returns true
 * when the chat is marked unread afterwards.
 */
export function toggleUnreadMark(code: string): boolean {
  const marked = state.unreadMarked.includes(code);
  const next = marked
    ? state.unreadMarked.filter((c) => c !== code)
    : [...state.unreadMarked, code];
  set({ unreadMarked: next });
  saveStringList(UNREAD_MARKED_KEY, next);
  return !marked;
}

/** WhatsApp-style mute durations. */
export const MUTE_PRESETS = [
  { id: "8h", label: "8 hours", ms: 8 * 60 * 60 * 1000 },
  { id: "1w", label: "1 week", ms: 7 * 24 * 60 * 60 * 1000 },
  { id: "1y", label: "1 year", ms: 365 * 24 * 60 * 60 * 1000 },
] as const;

/** "Until I turn it back on" — a far-future expiry that never practically ends. */
export const MUTE_FOREVER = Number.MAX_SAFE_INTEGER;

/** True while a chat's mute has not expired yet. */
export function isChatMuted(mutedUntil: Record<string, number>, code: string): boolean {
  const until = mutedUntil[code];
  return typeof until === "number" && until > Date.now();
}

/**
 * Snapshot of this device's chat mutes (space code -> expiry ms). Push
 * mirrors it onto the token row so muted chats stay silent while the app
 * is closed — see lib/push.ts syncPushMutes.
 */
export function getMutedUntil(): Record<string, number> {
  return { ...state.mutedUntil };
}

/** Mute a chat until `until` (epoch ms), or clear the mute with null. */
export function setChatMute(code: string, until: number | null): void {
  const next = { ...state.mutedUntil };
  if (until === null) delete next[code];
  else next[code] = until;
  set({ mutedUntil: next });
  saveMutedUntil(next);
}

/**
 * Drop expired mutes: storage hygiene, and the set() re-renders subscribers
 * so the 🔕 badge and the bell state clear without waiting for an unrelated
 * update. Idempotent — a no-op when nothing has expired.
 */
export function pruneExpiredMutes(): void {
  const now = Date.now();
  const entries = Object.entries(state.mutedUntil);
  if (!entries.some(([, until]) => until <= now)) return;
  const next: Record<string, number> = {};
  for (const [code, until] of entries) {
    if (until > now) next[code] = until;
  }
  set({ mutedUntil: next });
  saveMutedUntil(next);
}

/**
 * One-time upgrade: mutes used to live in `notificationMutedSpaces` as
 * space IDs with no expiry. Move them onto the code-keyed map as "until
 * turned off" once the space list is known. IDs that can't be mapped yet
 * stay in the legacy key for the next launch.
 */
function migrateLegacyMutes() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(LEGACY_MUTED_SPACES_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      window.localStorage.removeItem(LEGACY_MUTED_SPACES_KEY);
      return;
    }
    const byId = new Map(state.spaces.map((s) => [s.id, s.code]));
    const next = { ...state.mutedUntil };
    const remaining: string[] = [];
    let changed = false;
    for (const id of parsed) {
      if (typeof id !== "string") continue;
      const code = byId.get(id);
      if (!code) {
        remaining.push(id);
        continue;
      }
      if (!(code in next)) {
        next[code] = MUTE_FOREVER;
        changed = true;
      }
    }
    if (remaining.length === 0) window.localStorage.removeItem(LEGACY_MUTED_SPACES_KEY);
    else window.localStorage.setItem(LEGACY_MUTED_SPACES_KEY, JSON.stringify(remaining));
    if (changed) {
      set({ mutedUntil: next });
      saveMutedUntil(next);
    }
  } catch {
    /* ignore — the legacy list stays for the next attempt */
  }
}

/* ---------- offline outbox (queue text while offline, flush on reconnect) ---------- */

type OutboxEntry = {
  tempId: string;
  spaceId: string;
  text: string;
  threadParentId?: string;
  replyToId?: string;
  createdAt: number;
};

function loadOutboxEntries(): OutboxEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is OutboxEntry =>
        Boolean(e) &&
        typeof (e as OutboxEntry).tempId === "string" &&
        typeof (e as OutboxEntry).spaceId === "string" &&
        typeof (e as OutboxEntry).text === "string",
    );
  } catch {
    return [];
  }
}

function saveOutboxEntries(entries: OutboxEntry[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(entries.slice(-MAX_OUTBOX_ENTRIES)));
  } catch {
    /* ignore */
  }
}

function queueOfflineTextMessage(msg: {
  spaceId: string;
  text: string;
  threadParentId?: string;
  replyToId?: string;
}): boolean {
  const space = state.spaces.find((s) => s.id === msg.spaceId);
  if (!space) return false;
  const tempId = `queued_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const entry: OutboxEntry = {
    tempId,
    spaceId: msg.spaceId,
    text: msg.text,
    ...(msg.threadParentId !== undefined && { threadParentId: msg.threadParentId }),
    ...(msg.replyToId !== undefined && { replyToId: msg.replyToId }),
    createdAt: Date.now(),
  };
  const optimistic: Message = {
    id: tempId,
    spaceId: msg.spaceId,
    authorId: state.userId,
    authorName: state.displayName,
    kind: "text",
    text: msg.text,
    ...(msg.threadParentId !== undefined && { threadParentId: msg.threadParentId }),
    ...(msg.replyToId !== undefined && { replyToId: msg.replyToId }),
    createdAt: entry.createdAt,
    queued: true,
  };
  const outbox = [...loadOutboxEntries(), entry];
  saveOutboxEntries(outbox);
  set({ messages: [...state.messages, optimistic] });
  persistOfflineSnapshot();
  return true;
}

/** Sends queued offline messages in order. Runs on reconnect + after syncs. */
async function flushOutbox(): Promise<void> {
  if (typeof window === "undefined" || isOffline()) return;
  const entries = loadOutboxEntries();
  if (entries.length === 0) return;
  for (const entry of entries) {
    try {
      const ok = await insertMessage({
        spaceId: entry.spaceId,
        kind: "text",
        text: entry.text,
        ...(entry.threadParentId !== undefined && { threadParentId: entry.threadParentId }),
        ...(entry.replyToId !== undefined && { replyToId: entry.replyToId }),
      });
      if (!ok) break; // still offline / failing — retry on next reconnect
      saveOutboxEntries(loadOutboxEntries().filter((e) => e.tempId !== entry.tempId));
      set({ messages: state.messages.filter((m) => m.id !== entry.tempId) });
    } catch {
      break;
    }
  }
  persistOfflineSnapshot();
}

/** Cryptographically-strong picker for identity fallbacks (never Math.random-first). */
function securePick(alphabet: string, n: number): string {
  try {
    const buf = new Uint32Array(n);
    crypto.getRandomValues(buf);
    let out = "";
    for (let i = 0; i < n; i++) out += alphabet[(buf[i] ?? 0) % alphabet.length];
    return out;
  } catch {
    return Array.from(
      { length: n },
      () => alphabet[Math.floor(Math.random() * alphabet.length)],
    ).join("");
  }
}

const rand = (n: number) => securePick("0123456789", n);

const alnum = (n: number) => securePick("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", n);

// Wider 6+4 shape matches v2 key-derived IDs (~2^39.6 space) so fallback
// identities almost never collide with another user.
export const generateUserId = () => `MAMA-${rand(6)}-EY${alnum(4)}`;

// Long alphanumeric room tokens (XXXX-XXXX-XXXX). Legacy numeric codes stay joinable.

/* ---------- store ---------- */

// Deterministic initial state so SSR and the first client render match.
const initialState: State = {
  userId: "",
  displayName: "You",
  spaces: [],
  messages: [],
  activeSpaceId: null,
  jumpToMessageId: null,
  typingMap: {},
  readTimestamps: {},
  hiddenMessageIds: [],
  clearedChats: {},
  pinnedCodes: [],
  favoriteCodes: [],
  archivedCodes: [],
  mutedUntil: {},
  blockedUsers: {},
  unreadMarked: [],
  recents: [],
  ready: false,
  syncError: false,
};

let state: State = initialState;
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  emit();
}

export const store = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,
};

export function useChatState(): State {
  return useSyncExternalStore(store.subscribe, store.get, () => initialState);
}

/** Only writes (and therefore re-renders) when the flag actually changes. */
function setSyncError(failed: boolean) {
  if (state.syncError !== failed) set({ syncError: failed });
}

/** Reactive "last message sync failed" flag for load/error banners. */
export function useSyncError(): boolean {
  return useSyncExternalStore(
    store.subscribe,
    () => state.syncError,
    () => false,
  );
}

import {
  generatePermanentAccessKey,
  deriveUserIdFromAccessKey,
  createFullBackupPayload,
  parseBackupInput,
  validatePermanentAccessKey,
  isBackupToken,
} from "./accessKey";
// Static import is cycle-safe: contacts.ts only imports this module dynamically.
import { exportContacts, mergeContacts, pinContactKey, clearContacts } from "./contacts";
// Static import is cycle-safe: identity.ts never imports this module.
import {
  exportIdentityJwk,
  fetchAuthorKeys,
  verifyWireMessage,
  fingerprintOfPublicKey,
  registerIdentityKey,
  clearIdentityKey,
  requestAdminTicket,
  signWireMessage,
  importIdentityJwk,
  registrationHash,
} from "./identity";

/* ---------- persistence of local prefs ---------- */

type Prefs = {
  userId: string;
  displayName: string;
  codes: string[];
  permanentKey?: string;
};

let prefs: Prefs = { userId: "", displayName: "You", codes: [], permanentKey: "" };

function savePrefs() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

function loadPrefs() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) prefs = { ...prefs, ...(JSON.parse(raw) as Prefs) };
  } catch {
    /* ignore */
  }
  try {
    // Validate permanent access key; regenerate if missing or invalid
    if (!prefs.permanentKey || !validatePermanentAccessKey(prefs.permanentKey).valid) {
      prefs.permanentKey = generatePermanentAccessKey();
    }

    // Derive deterministic userId from permanent access key if missing
    if (!prefs.userId) {
      prefs.userId = deriveUserIdFromAccessKey(prefs.permanentKey);
    }
  } catch {
    // If derivation throws for any reason, generate a valid key and derive a
    // matching ID; only fall back to a random ID if secure keygen itself fails.
    try {
      prefs.permanentKey = generatePermanentAccessKey();
      prefs.userId = deriveUserIdFromAccessKey(prefs.permanentKey);
    } catch {
      prefs.userId = generateUserId();
    }
  }

  savePrefs();
}

/* ---------- read receipts (persisted so badges survive reload) ---------- */

function loadReadTimestamps(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(READ_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const clean: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
    }
    return clean;
  } catch {
    return {};
  }
}

/**
 * How many read stamps we keep on disk — comfortably above a realistic
 * chat count so a busy device never loses live chats' read state to the cap.
 */
const READ_TIMESTAMP_MAX = 300;

function saveReadTimestamps(next: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    // Cap stored entries so the value can't grow without bound — but evict
    // the RIGHT ones. The old code sliced the last 100 keys in INSERTION
    // order, so whichever chats happened to be added first fell off (they
    // came back as fully unread after every reload) while dead rooms kept
    // their slots forever. Evict chats that no longer exist first, then the
    // least recently read; everything else survives.
    let entries = Object.entries(next);
    if (entries.length > READ_TIMESTAMP_MAX) {
      const live = new Set(state.spaces.map((s) => s.id));
      entries.sort((a, b) => {
        const aLive = live.has(a[0]) ? 1 : 0;
        const bLive = live.has(b[0]) ? 1 : 0;
        // Dead rooms out first; among equals, the oldest stamp goes first.
        return aLive - bLive || a[1] - b[1];
      });
      entries = entries.slice(entries.length - READ_TIMESTAMP_MAX);
    }
    const trimmed: Record<string, number> = {};
    for (const [key, value] of entries) {
      if (typeof value === "number" && Number.isFinite(value)) trimmed[key] = value;
    }
    window.localStorage.setItem(READ_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore storage-denied contexts */
  }
}

/* ---------- delete-for-me (local hide, works for any message) ---------- */

function loadHiddenIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HIDDEN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
}

function saveHiddenIds(ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    // Cap stored entries so the value can't grow without bound.
    const trimmed = ids.length > 500 ? ids.slice(-500) : ids;
    window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore storage-denied contexts */
  }
}

function loadClearedChats(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CLEARED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [id, at] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof at === "number") out[id] = at;
    }
    return out;
  } catch {
    return {};
  }
}

function saveClearedChats(map: Record<string, number>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CLEARED_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage-denied contexts */
  }
}

/** Gap J: is this message inside a chat this device cleared? */
function isInClearedChat(spaceId: string, createdAt: number): boolean {
  const at = state.clearedChats[spaceId];
  return typeof at === "number" && createdAt <= at;
}

/** Messages minus the ones this device's user deleted for themselves. */
export function withoutHidden(
  messages: Message[],
  hiddenIds: string[] | Set<string>,
  /** Gap J: pass the store's map so useMemo deps track it (defaults to
   *  reading the store directly for any other caller). */
  clearedChats?: Record<string, number>,
): Message[] {
  const hidden = hiddenIds instanceof Set ? hiddenIds : new Set(hiddenIds);
  const cleared = clearedChats ?? state.clearedChats;
  const anyCleared = Object.keys(cleared).length > 0;
  if (hidden.size === 0 && !anyCleared) return messages;
  return messages.filter((m) => {
    if (hidden.has(m.id)) return false;
    const at = cleared[m.spaceId];
    return !(typeof at === "number" && m.createdAt <= at);
  });
}

/**
 * Hides a message on this device only ("Delete for me"). Works for any
 * message, including a friend's — the server copy is untouched so everyone
 * else still sees it. Survives reload via localStorage.
 */
export function hideMessageForMe(messageId: string): boolean {
  if (!messageId || state.hiddenMessageIds.includes(messageId)) return false;
  const next = [...state.hiddenMessageIds, messageId];
  set({ hiddenMessageIds: next });
  saveHiddenIds(next);
  return true;
}

/**
 * Undo for "Delete for me": puts messages back on this device. Returns how
 * many were actually restored. Star/pin state removed by the delete is not
 * rebuilt — the undo window is short and the message itself always returns.
 */
export function unhideMessages(messageIds: string[]): number {
  const wanted = new Set(messageIds);
  const before = state.hiddenMessageIds.length;
  const next = state.hiddenMessageIds.filter((id) => !wanted.has(id));
  if (next.length === before) return 0;
  set({ hiddenMessageIds: next });
  saveHiddenIds(next);
  return before - next.length;
}

/** Single-message variant of {@link unhideMessages}. */
export function unhideMessage(messageId: string): boolean {
  return unhideMessages([messageId]) > 0;
}

/**
 * Gap J: "Clear chat" — wipes every message in a room from THIS device,
 * including history not yet loaded; the server copy and everyone else's
 * view stay untouched. The marker anchors to the room's newest SERVER
 * timestamp (same clock domain as the messages), so clock skew can never
 * swallow a message sent right after the clear. Returns what the toast
 * should report plus what undo needs.
 */
export function clearChatForMe(spaceId: string): { cleared: number; previous: number | null } {
  if (!spaceId) return { cleared: 0, previous: null };
  const inRoom = state.messages.filter((m) => m.spaceId === spaceId);
  // Anchor at the newest message we hold. Nothing loaded yet → fall back
  // to now minus a skew margin, so a message arriving just after the
  // clear can't be hidden by a fast local clock.
  let anchor = 0;
  for (const m of inRoom) if (m.createdAt > anchor) anchor = m.createdAt;
  if (anchor === 0) anchor = Date.now() - 120_000;
  const previous = state.clearedChats[spaceId] ?? null;
  const next = { ...state.clearedChats, [spaceId]: anchor };
  set({ clearedChats: next });
  saveClearedChats(next);
  return { cleared: inRoom.length, previous };
}

/**
 * Undo for "Clear chat": drops (or rewinds) the marker so the messages
 * return on this device — including history that was never loaded.
 */
export function undoClearChat(spaceId: string, previous: number | null): void {
  const next = { ...state.clearedChats };
  if (previous === null) delete next[spaceId];
  else next[spaceId] = previous;
  set({ clearedChats: next });
  saveClearedChats(next);
}

/* ---------- wire markers ---------- */

// The `send_space_message` RPC only accepts classic kinds, so location,
// P2P invites and thread links are encoded into the legacy text/file
// columns and decoded back in toMessage. No DB migration required.
const P2P_MARKER = "__p2p__:";
const LOCATION_MARKER = "__location__:";
export const THREAD_MARKER = "\n__thread__:";

/* ---------- mapping ---------- */

export type SpaceRow = {
  id: string;
  name: string;
  code: string;
  created_at: string;
  owner_id?: string | null;
  has_password?: boolean | null;
  is_locked?: boolean | null;
  is_readonly?: boolean | null;
  require_approval?: boolean | null;
  expires_at?: string | null;
  pinned_message_id?: string | null;
  retention?: string | null;
  slow_mode_seconds?: number | null;
};
type MessageRow = {
  id: string;
  space_id: string;
  author_id: string;
  author_name: string;
  kind: string;
  text: string | null;
  data_url: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  forwarded: boolean;
  read_at?: string | null;
  edited_at?: string | null;
  sig?: string | null;
  reply_to?: string | null;
  thread_parent_id?: string | null;
  view_once?: boolean | null;
  viewed_by?: string[] | null;
  delivered_by?: string[] | null;
  created_at: string;
};

const toSpace = (r: SpaceRow): Space => ({
  id: r.id,
  name: r.name,
  code: r.code,
  createdAt: new Date(r.created_at).getTime(),
  ...(r.owner_id !== undefined && { ownerId: r.owner_id }),
  ...(r.has_password !== undefined && { hasPassword: Boolean(r.has_password) }),
  ...(r.is_locked !== undefined && { isLocked: Boolean(r.is_locked) }),
  ...(r.is_readonly !== undefined && { isReadonly: Boolean(r.is_readonly) }),
  ...(r.require_approval !== undefined && {
    requireApproval: Boolean(r.require_approval),
  }),
  ...(r.expires_at !== undefined && {
    expiresAt: r.expires_at ? new Date(r.expires_at).getTime() : null,
  }),
  ...(r.pinned_message_id !== undefined && { pinnedMessageId: r.pinned_message_id }),
  ...(r.retention != null && { retention: r.retention as SpaceRetention }),
  ...(r.slow_mode_seconds !== undefined && {
    slowModeSeconds: Number(r.slow_mode_seconds) || 0,
  }),
});

const toMessage = (r: MessageRow): Message => {
  // Wire decoding: location & P2P invites travel inside the legacy
  // text/file columns because the `send_space_message` RPC only accepts the
  // classic kinds (text/image/video/audio/file). See insertMessage below.
  let kind = r.kind as MediaKind;
  let text: string | undefined = r.text ?? undefined;
  const fileName: string | undefined = r.file_name ?? undefined;
  let fileSize: number | undefined = r.file_size != null ? Number(r.file_size) : undefined;
  let threadParentId: string | undefined = r.thread_parent_id ?? undefined;
  let threadFromMarker = false;
  const replyToId: string | undefined = r.reply_to ?? undefined;

  // Legacy fallback: thread relations used to ride inside the text as a
  // trailing marker. Prefer the real column; still strip a stray marker so it
  // never leaks into the rendered message.
  if (text && text.includes(THREAD_MARKER)) {
    const idx = text.lastIndexOf(THREAD_MARKER);
    const markerId = text.slice(idx + THREAD_MARKER.length).trim() || undefined;
    text = text.slice(0, idx) || undefined;
    if (!threadParentId && markerId) {
      threadParentId = markerId;
      threadFromMarker = true;
    }
  }

  let latitude: number | undefined;
  let longitude: number | undefined;
  let locationName: string | undefined;
  if (kind === "text" && text?.startsWith(LOCATION_MARKER)) {
    const payload = text.slice(LOCATION_MARKER.length);
    const [coords, ...nameParts] = payload.split("|");
    const [latStr, lngStr] = (coords ?? "").split(",");
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      kind = "location";
      latitude = lat;
      longitude = lng;
      locationName = nameParts.join("|") || undefined;
      text = undefined;
    }
  }

  let p2pTransferId: string | undefined;
  let p2pFileName: string | undefined;
  let p2pFileSize: number | undefined;
  let p2pMimeType: string | undefined;
  if (kind === "file" && text?.startsWith(P2P_MARKER)) {
    const payload = text.slice(P2P_MARKER.length);
    const [transferId, sizeStr, ...mimeParts] = payload.split("|");
    if (transferId) {
      kind = "p2p_file";
      p2pTransferId = transferId;
      const size = Number(sizeStr);
      p2pFileSize = Number.isFinite(size) ? size : undefined;
      p2pMimeType = mimeParts.join("|") || undefined;
      p2pFileName = fileName;
      text = undefined;
      // P2P bytes never touch the server, so keep server fileSize empty.
      fileSize = undefined;
    }
  }

  // View-once payloads this user can never open again — their own sent copy
  // (a receipt, not a viewer) or one they already opened — are dropped right
  // here at decode time, so the media never lands in state or the offline
  // snapshot. The "Opened" state is driven by viewed_by instead.
  const dropViewOncePayload =
    r.view_once === true &&
    (r.author_id === state.userId || (r.viewed_by ?? []).includes(state.userId));

  return {
    id: r.id,
    spaceId: r.space_id,
    authorId: r.author_id,
    authorName: r.author_name,
    kind,
    ...(text !== undefined && { text }),
    ...(r.data_url !== null && !dropViewOncePayload && { dataUrl: r.data_url }),
    ...(fileName !== undefined && kind !== "p2p_file" && { fileName }),
    ...(fileSize !== undefined && kind !== "p2p_file" && { fileSize }),
    ...(r.mime_type !== null && { mimeType: r.mime_type }),
    forwarded: r.forwarded,
    ...(r.read_at != null && { isRead: true, readAt: new Date(r.read_at).getTime() }),
    ...(r.edited_at != null && { editedAt: new Date(r.edited_at).getTime() }),
    ...(latitude !== undefined && { latitude }),
    ...(longitude !== undefined && { longitude }),
    ...(locationName !== undefined && { locationName }),
    ...(threadParentId !== undefined && { threadParentId }),
    ...(threadFromMarker && { threadFromMarker: true }),
    ...(replyToId !== undefined && { replyToId }),
    ...(p2pTransferId !== undefined && { p2pTransferId }),
    ...(p2pFileName !== undefined && { p2pFileName }),
    ...(p2pFileSize !== undefined && { p2pFileSize }),
    ...(p2pMimeType !== undefined && { p2pMimeType }),
    ...(typeof r.sig === "string" && r.sig && { sig: r.sig }),
    ...(r.view_once === true && { viewOnce: true }),
    ...(r.viewed_by !== undefined && { viewedBy: r.viewed_by ?? [] }),
    ...(r.delivered_by !== undefined && { deliveredBy: r.delivered_by ?? [] }),
    createdAt: new Date(r.created_at).getTime(),
  };
};

/* ---------- Phase 2 signature verification (TOFU) ---------- */

// Authors whose key change we already warned about this session.
const keyChangeWarned = new Set<string>();

/**
 * Verifies wire signatures for a batch of freshly fetched rows and stamps
 * `verified` on the decoded messages. Also pins contact keys on first
 * verified sighting (trust-on-first-use).
 */
async function attachVerification(
  code: string,
  rows: MessageRow[],
  decoded: Message[],
): Promise<void> {
  const signed = rows.filter((r) => typeof r.sig === "string" && r.sig);
  if (signed.length === 0) return;
  try {
    const keys = await fetchAuthorKeys(signed.map((r) => r.author_id));
    const byId = new Map(decoded.map((m) => [m.id, m]));
    await Promise.all(
      signed.map(async (row) => {
        const msg = byId.get(row.id);
        if (!msg) return;
        const pub = keys.get(row.author_id);
        if (!pub) {
          msg.verified = null;
          return;
        }
        const ok = await verifyWireMessage(pub, row.sig as string, {
          code,
          authorId: row.author_id,
          kind: row.kind,
          ...(row.text != null && { wireText: row.text }),
          ...(row.data_url != null && { dataUrl: row.data_url }),
          ...(row.file_name != null && { fileName: row.file_name }),
          forwarded: row.forwarded ?? false,
        });
        msg.verified = ok;
        if (!ok) return;
        // TOFU pin for friends.
        try {
          const print = await fingerprintOfPublicKey(pub.x, pub.y);
          if (print) {
            const res = pinContactKey(row.author_id, print);
            if (res === "changed" && !keyChangeWarned.has(row.author_id)) {
              keyChangeWarned.add(row.author_id);
              const { toast } = await import("sonner").catch(() => ({ toast: null }));
              (toast as { warning?: (t: string, o?: object) => void } | null)?.warning?.(
                `Security key changed for ${row.author_name || row.author_id}`,
                { description: "Verify it's really them before trusting new messages." },
              );
            }
          }
        } catch {
          /* pinning is best-effort */
        }
      }),
    );
  } catch {
    /* verification unavailable — messages stay unverified */
  }
}

/* ---------- hydrate + polling ---------- */

const POLL_MS = 10000;
/** Hard cap on a message-sync request — a hang can't stall the loop. */
const SYNC_TIMEOUT_MS = 20_000;
let pollTimer: ReturnType<typeof setInterval> | null = null;

async function passwordHashFor(code: string, password: string): Promise<string | null> {
  const pw = (password ?? "").trim();
  if (!pw) return null;
  const { hashRoomPassword } = await import("./roomCrypto");
  return hashRoomPassword(pw);
}

const ACCESS_ERRORS = [
  "SPACE_PASSWORD_",
  "SPACE_LOCKED",
  "SPACE_USER_BANNED",
  "SPACE_JOIN_PENDING",
] as const;

function isAccessError(e: unknown): boolean {
  return (
    e instanceof Error &&
    (e.message.startsWith("SPACE_PASSWORD_") ||
      e.message.includes("SPACE_LOCKED") ||
      e.message.includes("SPACE_USER_BANNED") ||
      e.message.includes("SPACE_JOIN_PENDING"))
  );
}

async function fetchSpace(
  code: string,
  password = "",
  opts?: { checkJoin?: boolean },
): Promise<Space | null> {
  try {
    const p_password_hash = await passwordHashFor(code, password);
    const { data, error } = await supabase.rpc("get_space_by_code", {
      p_code: code,
      ...(p_password_hash !== null && { p_password_hash }),
      p_user_id: state.userId || prefs.userId || "",
      p_check_join: opts?.checkJoin ?? false,
    });
    if (error) {
      const msg = error.message ?? "";
      if (ACCESS_ERRORS.some((k) => msg.includes(k))) {
        const key = msg.includes("SPACE_JOIN_PENDING")
          ? "SPACE_JOIN_PENDING"
          : msg.includes("SPACE_LOCKED")
            ? "SPACE_LOCKED"
            : msg.includes("SPACE_USER_BANNED")
              ? "SPACE_USER_BANNED"
              : msg.includes("SPACE_PASSWORD_REQUIRED")
                ? "SPACE_PASSWORD_REQUIRED"
                : "SPACE_PASSWORD_INVALID";
        throw new Error(key);
      }
      return null;
    }
    const row = (Array.isArray(data) ? data[0] : data) as SpaceRow | null;
    if (!row || !row.id || !row.code) return null;
    return toSpace(row);
  } catch (e) {
    if (isAccessError(e)) throw e;
    return null;
  }
}

async function decryptIfNeeded(msg: Message, code: string): Promise<Message> {
  const encText =
    typeof msg.text === "string" && msg.text.startsWith("__enc1__.") ? msg.text : null;
  const encMedia =
    typeof msg.dataUrl === "string" && msg.dataUrl.startsWith("__enc1__.") ? msg.dataUrl : null;
  // Legacy plaintext attachments (data:...) pass straight through untouched.
  if (!encText && !encMedia) return msg;
  try {
    const { decryptRoomText, decryptRoomDataUrl, getRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(code);

    let plainText: string | null = msg.text ?? null;
    if (encText) {
      plainText = await decryptRoomText(encText, code, pw);
      if (plainText === null) {
        return {
          ...msg,
          text: "🔒 Encrypted message — enter the Space password to decrypt.",
          locked: true,
        };
      }
    }

    let dataUrl = msg.dataUrl;
    if (encMedia) {
      const plain = await decryptRoomDataUrl(encMedia, code, pw);
      if (plain === null) {
        // Wrong password / corrupt payload: show a locked placeholder instead
        // of a broken <img>/<video> (media kinds only render when dataUrl exists).
        const { dataUrl: _undecryptable, ...rest } = msg;
        return {
          ...rest,
          kind: "text",
          text: "🔒 Encrypted attachment — enter the Space password to decrypt.",
          locked: true,
        };
      }
      dataUrl = plain;
    }

    if (!encText) return dataUrl === undefined ? msg : { ...msg, dataUrl };

    // Re-run wire decoding on the decrypted payload (thread/location markers).
    const decoded = toMessage({
      id: msg.id,
      space_id: msg.spaceId,
      author_id: msg.authorId,
      author_name: msg.authorName,
      kind: msg.kind === "p2p_file" || msg.kind === "location" ? "text" : msg.kind,
      text: plainText,
      data_url: dataUrl ?? null,
      file_name: msg.fileName ?? null,
      file_size: msg.fileSize ?? null,
      mime_type: msg.mimeType ?? null,
      forwarded: msg.forwarded ?? false,
      ...(msg.sig !== undefined && { sig: msg.sig }),
      ...(msg.replyToId !== undefined && { reply_to: msg.replyToId }),
      // A relation parsed from a legacy marker isn't a column value — let the
      // marker re-parse below instead of promoting it to one.
      ...(msg.threadParentId !== undefined &&
        !msg.threadFromMarker && { thread_parent_id: msg.threadParentId }),
      // View-once state is per-message, not per-payload: keep it when the
      // body is re-decoded from the decrypted wire text.
      ...(msg.viewOnce !== undefined && { view_once: msg.viewOnce }),
      ...(msg.viewedBy !== undefined && { viewed_by: msg.viewedBy }),
      ...(msg.deliveredBy !== undefined && { delivered_by: msg.deliveredBy }),
      created_at: new Date(msg.createdAt).toISOString(),
    } as MessageRow);
    return { ...decoded, id: msg.id, spaceId: msg.spaceId, createdAt: msg.createdAt };
  } catch {
    if (encMedia) {
      const { dataUrl: _undecryptable, ...rest } = msg;
      return {
        ...rest,
        kind: "text",
        text: "🔒 Encrypted attachment — unavailable.",
        locked: true,
      };
    }
    return { ...msg, text: "🔒 Encrypted message — unavailable.", locked: true };
  }
}

/**
 * Fetch a Space's messages. Without `afterMs` this returns the full retained
 * window (latest 100). With `afterMs` it only returns rows created at or after
 * that timestamp, which keeps 10 s background polls cheap (no refetch of the
 * whole window, no re-verification of every signature).
 */
/** Loads server-backed reaction rows and stamps them onto decoded messages. */
async function attachReactions(
  code: string,
  messages: Message[],
  p_password_hash: string | null,
  p_user_id: string,
): Promise<void> {
  if (messages.length === 0) return;
  try {
    const { data, error } = await supabase.rpc("get_space_reactions", {
      p_code: code,
      ...(p_password_hash !== null && { p_password_hash }),
      p_user_id,
    });
    if (error || !Array.isArray(data) || data.length === 0) return;
    type ReactionRec = Record<string, { count: number; mine: boolean; users: string[] }>;
    const byMessage = new Map<string, ReactionRec>();
    for (const row of data as { message_id: string; emoji: string; user_id: string }[]) {
      let rec = byMessage.get(row.message_id);
      if (!rec) {
        rec = {};
        byMessage.set(row.message_id, rec);
      }
      const cur = rec[row.emoji] ?? { count: 0, mine: false, users: [] as string[] };
      rec[row.emoji] = {
        count: cur.count + 1,
        mine: cur.mine || (p_user_id !== "" && row.user_id === p_user_id),
        // WHO reacted — the client used to throw this away and keep only the
        // count; it now drives the "see who reacted" list on the chip.
        users: cur.users.includes(row.user_id) ? cur.users : [...cur.users, row.user_id],
      };
    }
    for (const msg of messages) {
      const rec = byMessage.get(msg.id);
      if (rec) msg.reactions = rec;
    }
  } catch {
    /* reactions are best-effort — messages still render without them */
  }
}

async function fetchMessages(code: string, afterMs?: number): Promise<Message[]> {
  try {
    const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(code).trim();
    const p_password_hash = pw ? await hashRoomPassword(pw) : null;
    // A hung request must never stall the sync loop: 20 s hard cap. On
    // timeout the error path returns [] and the merge keeps what we hold.
    const { data, error } =
      afterMs != null
        ? await supabase
            .rpc("get_space_messages_since", {
              p_code: code,
              p_after: new Date(afterMs).toISOString(),
              ...(p_password_hash !== null && { p_password_hash }),
              p_user_id: state.userId || prefs.userId || "",
            })
            .abortSignal(AbortSignal.timeout(SYNC_TIMEOUT_MS))
        : await supabase
            .rpc("get_space_messages", {
              p_code: code,
              ...(p_password_hash !== null && { p_password_hash }),
              p_user_id: state.userId || prefs.userId || "",
            })
            .abortSignal(AbortSignal.timeout(SYNC_TIMEOUT_MS));
    if (error) {
      // Banned IDs surface on send + sync; keep polling quiet here.
      if ((error.message ?? "").includes("SPACE_USER_BANNED")) throw new Error("SPACE_USER_BANNED");
      // Real failure (network/RLS/RPC) — surface it so the UI can distinguish
      // "no messages yet" from "couldn't load messages".
      setSyncError(true);
      return [];
    }
    const rows = ((data ?? []) as MessageRow[]).map(toMessage);
    const decoded = await Promise.all(rows.map((m) => decryptIfNeeded(m, code)));
    await attachVerification(code, (data ?? []) as MessageRow[], decoded);
    await attachReactions(code, decoded, p_password_hash, state.userId || prefs.userId || "");
    setSyncError(false);
    return decoded;
  } catch (e) {
    if (e instanceof Error && e.message.includes("SPACE_USER_BANNED")) throw e;
    setSyncError(true);
    return [];
  }
}

/** How long each auto-destruct policy keeps messages (ms). 'off' = global 7-day default. */
const RETENTION_MS: Record<SpaceRetention, number> = {
  off: 7 * 24 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

function cutoffFor(spaceId: string, now = Date.now()): number {
  const space = state.spaces.find((s) => s.id === spaceId);
  const ms = RETENTION_MS[space?.retention ?? "off"] ?? RETENTION_MS.off;
  return now - ms;
}

/**
 * Drops messages past their Space's auto-destruct window (the client-side
 * mirror of the nightly prune, so the UI hides them the moment they expire).
 * Queued (unsent) messages are always kept. Pass `spaces` when filtering a
 * freshly fetched list whose Space rows aren't in state yet (hydrate).
 */
export function filterRetained(messages: Message[], spaces: Space[] = state.spaces): Message[] {
  const now = Date.now();
  const byId = new Map(spaces.map((s) => [s.id, s]));
  return messages.filter((m) => {
    if (m.queued) return true;
    const ms = RETENTION_MS[byId.get(m.spaceId)?.retention ?? "off"] ?? RETENTION_MS.off;
    return m.createdAt >= now - ms;
  });
}

export async function syncUserSpacesFromCloud(userId: string): Promise<string[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase.rpc("get_user_spaces", {
      p_user_id: userId,
    });
    const rows = !error && data && Array.isArray(data) ? (data as unknown as SpaceRow[]) : [];
    const cloudCodes = rows.map((s) => s.code).filter((c: string): c is string => Boolean(c));
    // Explicit memberships cover silent + legacy spaces (never messaged, no owner).
    const memberCodes = await fetchMemberCodes(userId);

    const merged = [...new Set([...prefs.codes, ...cloudCodes, ...memberCodes.map((r) => r.code)])];
    if (merged.length !== prefs.codes.length) {
      prefs.codes = merged;
      savePrefs();
    }
    return merged;
  } catch {
    return [];
  }
}

/** Best-effort membership registration (no-op until the migration is applied). */
async function registerMembership(code: string, userId: string): Promise<void> {
  if (!code || !userId) return;
  try {
    await supabase.rpc("register_space_member", { p_code: code, p_user_id: userId });
  } catch {
    /* ignore — membership simply isn't tracked yet */
  }
}

/** Drop our membership row when leaving a room (else the sync adopts it back). */
async function unregisterSpaceMember(code: string, userId: string): Promise<void> {
  if (!code || !userId) return;
  try {
    await supabase.rpc("unregister_space_member", { p_code: code, p_user_id: userId });
  } catch {
    /* best-effort — a lingering row is filtered by the left-code mark */
  }
}

/** Backfills memberships for all locally known codes (legacy/silent spaces). */
function backfillMemberships() {
  const userId = prefs.userId;
  if (!userId) return;
  for (const code of prefs.codes) {
    void registerMembership(code, userId);
  }
}

type MemberSpaceRow = { code: string; owner_id: string | null; is_direct: boolean };

async function fetchMemberCodes(userId: string): Promise<MemberSpaceRow[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase.rpc("get_member_space_codes", {
      p_user_id: userId,
    });
    if (error || !data) return [];
    return (data as MemberSpaceRow[]).filter((r) => Boolean(r?.code));
  } catch {
    return [];
  }
}

/* ---------- People auto-discovery: adopt rooms we were added to ---------- */

let lastMembershipSyncAt = 0;
let membershipSyncing = false;

/**
 * WhatsApp-like delivery: when a friend opens the direct chat (or anyone
 * adds us to a room), the server records our membership — pick up ANY room
 * we're a member of but don't have yet and adopt it with full history, even
 * when the push invite never arrived. Runs once at startup and is throttled
 * on the poll timer. Left/removed rooms are filtered by the tombstone marks.
 */
async function refreshMyMemberships() {
  const uid = prefs.userId || state.userId;
  if (!uid || isOffline() || membershipSyncing) return;
  if (lastMembershipSyncAt !== 0 && Date.now() - lastMembershipSyncAt < 15000) return;
  membershipSyncing = true;
  lastMembershipSyncAt = Date.now();
  try {
    const rows = await fetchMemberCodes(uid);

    // WhatsApp-style titles: link every DIRECT room to MY contact for the
    // friend who owns it (each side does this independently) so both sides
    // show their own nickname for the other person — never the creator's
    // "Chat with X" from the wrong perspective. Local-only, best-effort.
    try {
      const contacts = await import("./contacts");
      for (const row of rows) {
        if (!row.is_direct || !row.owner_id || row.owner_id === uid) continue;
        const contact = contacts.getContact(row.owner_id);
        if (contact && contact.spaceCode !== row.code) {
          contacts.linkContactSpace(contact.id, row.code);
        }
      }
    } catch {
      /* titles fall back to the room name until contacts are available */
    }

    const known = new Set(prefs.codes);
    const fresh = rows.map((r) => r.code).filter((c) => !known.has(c) && !isSpaceLeft(c));
    if (fresh.length === 0) return;

    const { getRoomPassword } = await import("./roomCrypto");
    const adoptedSpaces: Space[] = [];
    const adoptedMessages: Message[] = [];
    for (const code of fresh) {
      try {
        // Locked/password-gated rooms throw access errors here — they stay
        // code+password gated until the user opens them explicitly; only
        // openly accessible rooms are adopted automatically.
        const space = await fetchSpace(code, getRoomPassword(code));
        if (!space || !space.code) continue;
        adoptedSpaces.push(space);
        rememberCode(space.code);
        void registerMembership(space.code, uid);
        const history = await fetchMessages(space.code).catch(() => []);
        adoptedMessages.push(...history);
      } catch {
        continue;
      }
    }
    if (adoptedSpaces.length === 0) return;

    const knownIds = new Set(state.spaces.map((s) => s.id));
    const knownCodes = new Set(state.spaces.map((s) => s.code));
    const newSpaces = adoptedSpaces.filter((s) => !knownIds.has(s.id) && !knownCodes.has(s.code));
    if (newSpaces.length === 0) return;
    const messageIds = new Set(state.messages.map((m) => m.id));
    set({
      spaces: [...newSpaces, ...state.spaces],
      messages: [...state.messages, ...adoptedMessages.filter((m) => !messageIds.has(m.id))],
    });
    persistOfflineSnapshot();
  } catch {
    /* best-effort — the next tick retries */
  } finally {
    membershipSyncing = false;
  }
}

async function loadSpaces() {
  // Local identity is already hydrated from storage. Render the app before
  // waiting on Supabase so a slow or unavailable network cannot trap mobile
  // users on the startup screen.
  set({ ready: true });

  // Fully offline: serve the last saved snapshot so the app opens with the
  // user's spaces + recent messages, then drain any queued sends on reconnect.
  if (isOffline()) {
    restoreOfflineSnapshot();
    setSyncError(true);
    return;
  }

  // Advertise the memberships this device knows about (heals legacy/silent
  // spaces for future restores on other devices). Fire-and-forget.
  backfillMemberships();

  if (prefs.userId && prefs.codes.length === 0) {
    try {
      await syncUserSpacesFromCloud(prefs.userId);
    } catch {
      /* offline mid-sync — snapshot below covers the UI */
    }
  }

  if (prefs.codes.length === 0) {
    const snapshot = loadOfflineSnapshot();
    if (snapshot && snapshot.spaces.length > 0) {
      restoreOfflineSnapshot();
    } else {
      set({ spaces: [], messages: [] });
    }
    return;
  }

  try {
    // NOTE: the client no longer calls cleanup_expired_chats directly —
    // EXECUTE was revoked from anon in the security-hardening migration.
    // Pruning is owned by the nightly pg_cron job plus the per-read sweeps.
    const { getRoomPassword } = await import("./roomCrypto");
    // Keep password-gated rooms visible even when the cached password is
    // missing (fresh tab before migration, user cleared storage, join on a
    // second device). Previously these were filtered out here, which made a
    // freshly created password Space "automatically disappear" a moment later.
    const prevByCode = new Map(state.spaces.map((s) => [s.code, s]));
    const snapByCode = new Map((loadOfflineSnapshot()?.spaces ?? []).map((s) => [s.code, s]));
    const lockedPlaceholder = (code: string): Space => {
      const prev = prevByCode.get(code);
      if (prev) return { ...prev, hasPassword: true };
      const snap = snapByCode.get(code);
      if (snap) return { ...snap, hasPassword: true };
      return {
        // Stable synthetic id so the row survives reloads until the user
        // unlocks it (unlock swaps in the real server id).
        id: `locked-${code.replace(/[^A-Z0-9]/gi, "").toUpperCase()}`,
        name: "Locked Space",
        code,
        createdAt: Date.now(),
        hasPassword: true,
      };
    };
    // Codes the server explicitly rejected as banned (kicked). These are
    // forgotten unconditionally — even a locally password-gated copy must
    // not survive a kick.
    const bannedCodes = new Set<string>();
    const results = await Promise.all(
      prefs.codes.map(async (code) => {
        try {
          const space = await fetchSpace(code, getRoomPassword(code));
          // Null = not found on server (deleted/expired). Fall back to the
          // local copy only when we know it is password-gated; genuinely
          // deleted rooms should drop out. We can't tell here, so keep the
          // local locked copy rather than silently wiping chat history.
          if (!space) {
            const local = prevByCode.get(code) ?? snapByCode.get(code);
            if (local?.hasPassword) return local;
            if (local && getRoomPassword(code)) return local;
            return null;
          }
          return space;
        } catch (e) {
          // Kicked users lose the room: drop it from this device for good.
          if (e instanceof Error && e.message.includes("SPACE_USER_BANNED")) {
            bannedCodes.add(code);
            return null;
          }
          // Password-gated rooms stay listed locally; user can unlock or leave.
          if (e instanceof Error && e.message.startsWith("SPACE_PASSWORD_")) {
            return lockedPlaceholder(code);
          }
          const local = prevByCode.get(code) ?? snapByCode.get(code);
          if (local) return local;
          return lockedPlaceholder(code);
        }
      }),
    );
    const spaces = results.filter(
      (s): s is Space => s !== null && Boolean(s.id) && Boolean(s.code),
    );
    // Forget codes the server rejected (kicked/deleted) so they never resurrect.
    const liveCodes = new Set(spaces.map((s) => s.code));
    const deadCodes = prefs.codes.filter(
      (c) =>
        bannedCodes.has(c) ||
        (!liveCodes.has(c) && !prevByCode.get(c)?.hasPassword && !snapByCode.get(c)?.hasPassword),
    );
    if (deadCodes.length > 0) {
      prefs.codes = prefs.codes.filter((c) => !deadCodes.includes(c));
      savePrefs();
      for (const c of deadCodes) {
        // MY ROOMS must not keep entries for rooms we were kicked out of.
        forgetSpaceCode(c);
        try {
          clearRoomPassword(c);
        } catch {
          /* ignore */
        }
      }
      // The offline cache must forget them too, or the snapshot fallback
      // below (and any offline start) would resurrect the banned room.
      purgeSnapshotCodes(deadCodes);
    }
    const messageLists = await Promise.all(
      spaces.map((s) =>
        fetchMessages(s.code).catch((e) => {
          // A mid-sync kick surfaces here; the next sync drops the room.
          if (e instanceof Error && e.message.includes("SPACE_USER_BANNED")) return [];
          return [];
        }),
      ),
    );
    const validMessages = filterRetained(messageLists.flat(), spaces);

    // Empty fetch while we hold a snapshot usually means the network dropped
    // mid-sync — keep showing the saved data instead of blanking the app.
    if (spaces.length === 0 && validMessages.length === 0) {
      if (restoreOfflineSnapshot()) {
        void flushOutbox();
        return;
      }
    }

    set({
      spaces,
      messages: validMessages,
      // Keep the current selection when it is still valid; otherwise show
      // the space list — launching the app never auto-opens a chat.
      activeSpaceId: resolveActiveSpaceId(spaces),
    });
    persistOfflineSnapshot();
    void flushOutbox();
  } catch {
    // Keep the application usable if a network request is interrupted.
    restoreOfflineSnapshot();
    set({ ready: true, syncError: true });
  }
}

/** Full-window refresh cadence so edits/deletes of older rows are still seen. */
const FULL_REFRESH_EVERY = 12; // ~2 min at POLL_MS = 10s
/** Overlap back from the newest held message to absorb clock skew. */
const SYNC_OVERLAP_MS = 15000;
const fullRefreshCounter = new Map<string, number>();

/**
 * Refresh ONE room: fetch its newest rows and merge them into the global
 * message list. Works for the open chat and for background rooms alike.
 * Callers go through queueRefresh() so two concurrent merges can't clobber
 * each other's `set()` — each run re-reads the store the previous one wrote.
 */
async function refreshSpace(space: Space) {
  if (isOffline()) return;
  const currentRetained = filterRetained(state.messages.filter((m) => !m.queued));

  // Incremental sync: ask only for rows newer than what we already hold.
  // Every FULL_REFRESH_EVERY-th poll re-reads the full window so edits and
  // deletes of older messages (which don't move created_at) still arrive.
  const held = filterRetained(state.messages.filter((m) => m.spaceId === space.id && !m.queued));
  const latest = held.reduce((max, m) => Math.max(max, m.createdAt), 0);
  const nth = (fullRefreshCounter.get(space.code) ?? 0) + 1;
  fullRefreshCounter.set(space.code, nth);
  const fullRefresh = !latest || nth % FULL_REFRESH_EVERY === 0;
  const freshRaw = await fetchMessages(
    space.code,
    fullRefresh ? undefined : latest - SYNC_OVERLAP_MS,
  ).catch((e: unknown) => {
    // Removed while we were polling: drop the room here instead of letting
    // the rejection escape (the queued caller would surface it as an
    // uncaught error). Any other failure already returns [] inside.
    if (e instanceof Error && e.message.includes("SPACE_USER_BANNED")) return null;
    return [];
  });
  if (freshRaw === null) {
    dropBannedSpace(space.code);
    return;
  }
  const fresh = filterRetained(freshRaw);

  // Incremental results only contain new/overlapping rows — merge them over
  // the messages we hold instead of replacing the whole Space window.
  const freshIds = new Set(fresh.map((m) => m.id));
  let spaceMessages: Message[];
  if (fullRefresh) {
    const freshOldest = fresh.reduce(
      (min, m) => Math.min(min, m.createdAt),
      Number.POSITIVE_INFINITY,
    );
    // A full window (100 rows) means older held messages fall outside it and
    // can't be checked for deletion — keep them so scroll-up history survives
    // refreshes. Rows inside the window that vanished were deleted: drop them.
    // A short window covers everything, so only `fresh` survives.
    // Imported history (gap #11) is NOT on the server, so it survives every
    // window — otherwise a short full refresh would wipe a restored chat
    // moments after the import.
    const keptExtra = held.filter(
      (m) =>
        !freshIds.has(m.id) && (m.imported || (fresh.length >= 100 && m.createdAt < freshOldest)),
    );
    spaceMessages = [...keptExtra, ...fresh].sort((a, b) => a.createdAt - b.createdAt);
  } else {
    spaceMessages = [...held.filter((m) => !freshIds.has(m.id)), ...fresh].sort(
      (a, b) => a.createdAt - b.createdAt,
    );
  }

  // Global chronological order: per-chat consumers filter by spaceId, so
  // interleaving rooms is neutral — and it keeps every room's queued
  // (offline) rows in their true position instead of dropping them
  // (background rooms used to lose them entirely) or hoisting them above
  // the conversation's newer messages.
  set({
    messages: [
      ...currentRetained.filter((message) => message.spaceId !== space.id),
      ...spaceMessages,
      ...state.messages.filter((m) => m.queued),
    ].sort((a, b) => a.createdAt - b.createdAt),
  });
  persistOfflineSnapshot();
}

/** Serialises refreshes: every merge reads the state the previous one wrote. */
let refreshQueue: Promise<void> = Promise.resolve();
function queueRefresh(run: () => Promise<void>): Promise<void> {
  refreshQueue = refreshQueue.then(run, run).catch(() => undefined);
  return refreshQueue;
}

function refreshActiveSpace(): Promise<void> {
  const active = state.spaces.find((s) => s.id === state.activeSpaceId);
  if (!active) return Promise.resolve();
  return queueRefresh(() => refreshSpace(active));
}

/** Refresh one specific room. No-op when it IS the open chat. */
function refreshSpaceById(spaceId: string): Promise<void> {
  if (spaceId === state.activeSpaceId) return Promise.resolve();
  const space = state.spaces.find((s) => s.id === spaceId);
  if (!space) return Promise.resolve();
  return queueRefresh(() => refreshSpace(space));
}

/** Round-robin cursor over the rooms that aren't open. */
let backgroundCursor = 0;

/**
 * Background chats never used to fetch anything — only the open room was
 * polled, so badges, previews and unread counts froze until you clicked the
 * chat or restarted the app. Sweep the non-open rooms round-robin (one per
 * tick by default) so every room stays live without firing one query per
 * room per poll. The realtime INSERT wake targets the exact room instead;
 * this is the safety net when realtime drops.
 */
async function refreshBackgroundSpaces(limit = 1) {
  if (isOffline()) return;
  const others = state.spaces.filter((s) => s.id !== state.activeSpaceId);
  if (others.length === 0) return;
  backgroundCursor %= others.length;
  const take = Math.min(limit, others.length);
  for (let i = 0; i < take; i += 1) {
    const target = others[backgroundCursor % others.length];
    backgroundCursor = (backgroundCursor + 1) % others.length;
    if (!target) continue;
    await queueRefresh(() => refreshSpace(target));
  }
}

/**
 * Merge messages from an exported chat file (gap #11) into a space.
 * Local-only: the server has no such rows and RLS blocks direct inserts,
 * so the copies are tagged `imported` (kept alive by refreshActiveSpace)
 * and persisted through the offline snapshot. Returns how many NEW rows
 * were added (duplicates — ids already held — are skipped).
 */
export function importChatMessages(spaceId: string, incoming: Message[]): number {
  if (!spaceId || incoming.length === 0) return 0;
  const held = new Set(state.messages.filter((m) => m.spaceId === spaceId).map((m) => m.id));
  const fresh: Message[] = [];
  for (const m of incoming) {
    if (held.has(m.id)) continue;
    held.add(m.id);
    // Remap to the open chat (the file may come from a copy made before a
    // room rename/migration) and never mark them queued — queued means
    // "waiting to send", and these must not go to the wire.
    fresh.push({ ...m, spaceId, queued: false, imported: true });
  }
  if (fresh.length === 0) return 0;
  set({
    messages: [...state.messages, ...fresh].sort((a, b) => a.createdAt - b.createdAt),
  });
  persistOfflineSnapshot();
  return fresh.length;
}

export function hydrate() {
  if (typeof window === "undefined") return;

  // Idempotent: render-phase and effect calls after the first run must be
  // no-ops. The guard runs FIRST so repeat calls never stack the fail-safe
  // timer below and never re-wipe a shared device's freshly-created identity.
  if (hydrated) {
    if (!state.ready) set({ ready: true });
    return;
  }
  hydrated = true;

  // Shared-device safety: never resume a previous identity here.
  if (isEphemeralDevice()) {
    wipeStoredIdentity();
  }
  if (!ephemeralListenerAttached) {
    ephemeralListenerAttached = true;
    window.addEventListener("pagehide", () => {
      if (isEphemeralDevice()) wipeStoredIdentity();
    });
  }
  // Away message: watch for arrivals from anywhere in the app (only ever
  // reacts to messages that appear after this point — history is seeded).
  ensureAwayWatcher();

  // Fail-safe timeout: ensure ready is NEVER trapped at false on mobile devices
  setTimeout(() => {
    if (!state.ready) {
      set({ ready: true });
    }
  }, 1000);

  try {
    loadPrefs();
    set({
      userId: prefs.userId,
      displayName: prefs.displayName,
      readTimestamps: loadReadTimestamps(),
      hiddenMessageIds: loadHiddenIds(),
      clearedChats: loadClearedChats(),
      pinnedCodes: loadPinnedCodes(),
      favoriteCodes: loadFavoriteCodes(),
      archivedCodes: loadArchivedCodes(),
      mutedUntil: loadMutedUntil(),
      blockedUsers: loadBlockedUsers(),
      unreadMarked: loadStringList(UNREAD_MARKED_KEY),
      recents: loadRecents(),
      ready: true,
    });
    // Purge the legacy launch-restore key (the "reopen last room on start"
    // behavior is gone; nothing reads it anymore).
    try {
      window.localStorage.removeItem(LAST_SPACE_KEY);
    } catch {
      /* ignore */
    }
    // Show the last saved chats instantly so the app opens offline; the
    // network sync below refreshes them when possible.
    restoreOfflineSnapshot();
    // Publish our identity key so friends can verify our messages.
    ensureRegisteredIdentity();
    void (async () => {
      try {
        await loadSpaces();
        // Legacy ID-based mutes can only be mapped once the list is known.
        migrateLegacyMutes();
      } catch {
        restoreOfflineSnapshot();
        set({ ready: true });
      }
      // Adopt any room our identity was added to while we were away (direct
      // chats, invites whose push never arrived).
      void refreshMyMemberships();
      // Never attempt an invite join with no network — it always fails.
      if (isOffline()) return;
      const inviteCode = new URLSearchParams(window.location.search).get("space");
      if (!inviteCode) return;

      const joined = await joinSpace(inviteCode);
      if (joined) {
        window.history.replaceState({}, "", window.location.pathname);
      }
    })();
  } catch {
    restoreOfflineSnapshot();
    set({ ready: true });
  }

  if (!onlineListenerAttached) {
    onlineListenerAttached = true;
    window.addEventListener("online", () => {
      void flushOutbox();
      void refreshActiveSpace();
      // Full sweep after a disconnect: messages sent while we were offline
      // won't re-trigger the realtime wake for rooms we never polled.
      void refreshBackgroundSpaces(state.spaces.length);
      void refreshMyMemberships();
      ensureRegisteredIdentity();
    });
  }

  if (!pollTimer) {
    pollTimer = setInterval(() => {
      // A hidden tab doesn't need the sweep: realtime still delivers, and
      // the catch-up listener below runs the moment we're visible again.
      if (document.hidden) return;
      void refreshActiveSpace();
      // Background rooms: one per tick (round-robin), so the chat list's
      // badges and previews stay live without one query per room per tick.
      void refreshBackgroundSpaces();
      // Internally throttled: membership sync runs every other tick (~15 s).
      void refreshMyMemberships();
    }, POLL_MS);
  }

  // Coming back from a hidden tab: run one catch-up pass immediately — the
  // same sweep as the reconnect path (full background refresh, since badges
  // can be minutes stale past the browser's background timer throttling).
  if (!visibleListenerAttached) {
    visibleListenerAttached = true;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      void refreshActiveSpace();
      void refreshBackgroundSpaces(state.spaces.length);
      void refreshMyMemberships();
    });
  }

  // WEBSOCKET PUSH: an INSERT or UPDATE into `messages` (already in the
  // realtime publication) wakes the sync immediately instead of waiting
  // for the next 10 s poll. The poll stays as the safety net — realtime
  // can silently drop. Note RLS on messages is wide open (every client
  // sees every change), so we only wake for rooms THIS identity is in.
  if (!dbPushAttached) {
    dbPushAttached = true;
    try {
      const channel = supabase.channel("db-message-push");
      let wakeTimer: ReturnType<typeof setTimeout> | undefined;
      const pendingRooms = new Set<string>();
      const wake = (spaceId: string) => {
        // Coalesce bursts: at most one refresh pass per second.
        pendingRooms.add(spaceId);
        if (wakeTimer !== undefined) return;
        wakeTimer = setTimeout(() => {
          wakeTimer = undefined;
          const rooms = [...pendingRooms];
          pendingRooms.clear();
          void refreshActiveSpace();
          // A room that isn't open needs its own fetch — nothing else
          // fetches it, which is why background chats used to freeze.
          for (const id of rooms) void refreshSpaceById(id);
          void refreshMyMemberships();
          void flushOutbox(); // an arriving message proves the network is up
        }, 1000);
      };
      // UPDATEs reach us too: an edit rewrites the row, and without this
      // the other side only saw it on the next 10 s poll. UPDATE also
      // fires for read/delivery stamps, but those marks are idempotent —
      // each event costs at most one (debounced) refresh pass.
      const onRowChange = (payload: { new: unknown }) => {
        const rec = payload.new as { space_id?: unknown } | null;
        const sid = rec && typeof rec === "object" ? rec.space_id : undefined;
        if (typeof sid !== "string") return;
        if (!state.spaces.some((s) => s.id === sid)) return;
        wake(sid);
      };
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages" },
          onRowChange,
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "messages" },
          onRowChange,
        )
        .subscribe();
    } catch {
      /* realtime unavailable — the poll above remains the safety net */
    }
  }
}

/* ---------- actions ---------- */

/* ---------- Phase 2 identity registration ---------- */

/** Publish our identity public key (first-claim-wins). Fire-and-forget safe. */
export function ensureRegisteredIdentity(): void {
  try {
    if (typeof window === "undefined" || isOffline()) {
      // Retry on reconnect: registration needs the network.
      return;
    }
    const uid = prefs.userId || state.userId;
    const key = prefs.permanentKey;
    if (!uid || !key) return;
    void (async () => {
      try {
        await registerIdentityKey(uid, key);
      } catch {
        /* best-effort */
      }
    })();
  } catch {
    /* ignore */
  }
}

export function signInWithId(id: string) {
  prefs.userId = id.trim().toUpperCase();
  savePrefs();
  set({ userId: prefs.userId });
  ensureRegisteredIdentity();
}

export function regenerateId() {
  // A fresh identity needs a fresh permanent key: the userId is derived from
  // the key, so generating a random ID alone would orphan the key and break
  // cross-device restore.
  prefs.permanentKey = generatePermanentAccessKey();
  prefs.userId = deriveUserIdFromAccessKey(prefs.permanentKey);
  savePrefs();
  set({ userId: prefs.userId });
  // New identity = new keypair: drop the old device key so one is generated.
  try {
    clearIdentityKey();
  } catch {
    /* ignore */
  }
  ensureRegisteredIdentity();
}

export function setDisplayName(name: string) {
  prefs.displayName = name || "You";
  savePrefs();
  set({ displayName: prefs.displayName });
}

function rememberCode(code: string) {
  if (!code) return;
  if (!prefs.codes.includes(code)) {
    prefs.codes = [code, ...prefs.codes];
    savePrefs();
  }
}

type RoomMode = "quick" | "private";

export async function createSpace(
  name: string,
  opts?: { password?: string; mode?: RoomMode },
): Promise<Space | null> {
  const password = (opts?.password ?? "").trim();
  const mode: RoomMode = opts?.mode === "quick" ? "quick" : "private";
  if (password && password.length < 4)
    throw new Error("Room password must be at least 4 characters.");
  const p_password_hash = password
    ? await (await import("./roomCrypto")).hashRoomPassword(password)
    : null;
  const { data, error } = await supabase.rpc("create_space", {
    p_name: name.trim() || "New Space",
    p_owner_id: state.userId,
    ...(p_password_hash !== null && { p_password_hash }),
    p_mode: mode,
  });
  const row = (Array.isArray(data) ? data[0] : data) as SpaceRow | null;
  if (error) throw new Error(error.message);
  if (!row) throw new Error("The Space service returned no Space.");

  const space = toSpace(row);
  if (password) {
    const { setRoomPassword } = await import("./roomCrypto");
    setRoomPassword(space.code, password);
    space.hasPassword = true;
  }
  rememberCode(space.code);
  void registerMembership(space.code, state.userId);
  set({ spaces: [space, ...state.spaces], activeSpaceId: space.id });
  markSpaceActive(space.code);
  persistOfflineSnapshot();
  return space;
}

export async function joinSpace(rawCode: string, password = ""): Promise<Space | null> {
  const { normalizeSpaceCode } = await import("./spaceCode");
  const { setRoomPassword } = await import("./roomCrypto");
  const formatted = normalizeSpaceCode(rawCode);
  // Unknown shape: not a legacy numeric code and not a new token.
  if (!formatted) return null;

  const local = state.spaces.find((s) => s.code === formatted);
  // A synthetic "locked-…" row (or any row when a password was just typed)
  // must still hit the server so the real id + history replace the placeholder.
  const mustFetch = !local || local.id.startsWith("locked-") || Boolean(password.trim());
  if (local && !mustFetch) {
    set({ activeSpaceId: local.id });
    markSpaceActive(local.code);
    void registerMembership(local.code, state.userId);
    // Re-decrypt history now that a password may have been supplied.
    void refreshActiveSpace();
    return local;
  }
  if (local && password.trim()) setRoomPassword(local.code, password.trim());

  // Access errors (password/locked/banned) propagate so the UI can prompt
  // instead of "invalid code".
  const { getRoomPassword: getPw } = await import("./roomCrypto");
  const space: Space | null = await fetchSpace(formatted, password.trim() || getPw(formatted), {
    checkJoin: true,
  });
  if (!space || !space.id || !space.code) return null;
  if (password.trim()) setRoomPassword(space.code, password.trim());
  clearSpaceLeftMark(space.code); // explicit join overrides a left-room mark
  rememberCode(space.code);
  try {
    await supabase.rpc("register_space_member", {
      p_code: space.code,
      p_user_id: state.userId,
    });
  } catch {
    // Lock/ban races surface on the fetch above; registration is best-effort.
  }

  const history = await fetchMessages(space.code).catch(() => []);
  const existingIds = new Set(state.messages.map((m) => m.id));

  set({
    spaces: [space, ...state.spaces.filter((s) => s.id !== space.id && s.code !== space.code)],
    messages: [...state.messages, ...history.filter((m) => !existingIds.has(m.id))],
    activeSpaceId: space.id,
  });
  markSpaceActive(space.code);
  persistOfflineSnapshot();
  return space;
}

/**
 * People (WhatsApp-like): open THE shared 1:1 room for an identity pair.
 * The server keeps one thread per pair — whoever asks first creates it, and
 * BOTH identities are pre-registered as members, so the friend's device
 * discovers the room through the membership sync even when no push invite
 * arrives. Both sides therefore always land on the same room code.
 *
 * Stranger gate (message requests): a NEW thread is only created when the
 * recipient has consented (dm_approvals — uploaded when they save you in
 * People, or when they accept a request). Otherwise the server queues a
 * dm_requests row and this resolves {status:'requested'} — no membership,
 * no room, nothing on their side until they approve.
 * Throws on RPC failure so callers can fall back to the legacy flow.
 */
type DirectOpenResult = { status: "open"; space: Space } | { status: "requested" };

/**
 * Pull an already-open direct room into local state — the shared tail of
 * get_or_create_direct_space and Meet someone. With `open` the UI jumps
 * straight into it; without it the room only joins the chat list (never
 * yank the user into a chat they didn't tap).
 */
export async function adoptDirectSpace(row: SpaceRow, me: string, open: boolean): Promise<Space> {
  const space = toSpace(row);
  clearSpaceLeftMark(space.code); // explicit open = the user wants back in
  rememberCode(space.code);
  void registerMembership(space.code, me);
  const history = await fetchMessages(space.code).catch(() => []);
  const existingIds = new Set(state.messages.map((m) => m.id));
  set({
    spaces: [space, ...state.spaces.filter((s) => s.id !== space.id && s.code !== space.code)],
    messages: [...state.messages, ...history.filter((m) => !existingIds.has(m.id))],
    ...(open ? { activeSpaceId: space.id } : {}),
  });
  if (open) markSpaceActive(space.code);
  persistOfflineSnapshot();
  return space;
}

export async function getOrCreateDirectSpace(
  otherId: string,
  name: string,
): Promise<DirectOpenResult | null> {
  const me = state.userId || prefs.userId || "";
  if (!me || !otherId.trim()) return null;
  const { data, error } = await supabase.rpc("get_or_create_direct_space", {
    p_me: me,
    p_other: otherId.trim(),
    p_name: name,
    // What the recipient sees in their Requests inbox: OUR name for ourselves
    // (they have no saved nickname for us — we may be a stranger to them).
    p_from_name: (state.displayName || "").slice(0, 40),
  });
  if (error) throw new Error(error.message);
  const payload = (Array.isArray(data) ? data[0] : data) as {
    status?: string;
    space?: SpaceRow | null;
  } | null;
  if (!payload) return null;
  if (payload.status !== "open") return { status: "requested" };
  const row = payload.space;
  if (!row || !row.id || !row.code) return null;

  const space = await adoptDirectSpace(row, me, true);
  return { status: "open", space };
}

/** Owner-only: set/change/remove the room password (empty removes). */
export async function setSpacePassword(spaceId: string, password: string): Promise<boolean> {
  const space = state.spaces.find((s) => s.id === spaceId);
  if (!space || space.ownerId !== state.userId) return false;
  const pw = password.trim();
  const { hashRoomPassword, setRoomPassword } = await import("./roomCrypto");
  const p_password_hash = pw ? await hashRoomPassword(pw) : null;
  const p_ticket = await ownerTicket("set_password", space);
  const { data, error } = await supabase.rpc("set_space_password", {
    p_code: space.code,
    p_owner_id: state.userId,
    ...(p_password_hash !== null && { p_password_hash }),
    ...(p_ticket !== null && { p_ticket }),
  });
  if (error || data !== true) return false;
  setRoomPassword(space.code, pw);
  set({
    spaces: state.spaces.map((s) => (s.id === spaceId ? { ...s, hasPassword: Boolean(pw) } : s)),
  });
  return true;
}

function ownerSpace(spaceId: string): Space | null {
  const space = state.spaces.find((s) => s.id === spaceId);
  if (!space || !state.userId || space.ownerId !== state.userId) return null;
  return space;
}

type AdminAction =
  | "set_password"
  | "set_lock"
  | "set_readonly"
  | "kick"
  | "unban"
  | "delete_space"
  | "set_approval"
  | "respond_join"
  | "set_slow_mode";

/** Mint a signed admin ticket (null when identity is unavailable). */
async function ownerTicket(action: AdminAction, space: Space): Promise<string | null> {
  try {
    return await requestAdminTicket(action, space.code, state.userId);
  } catch {
    return null;
  }
}

/** Owner-only: lock/unlock the room (locked rooms reject new joins). */
export async function setSpaceLock(spaceId: string, locked: boolean): Promise<boolean> {
  const space = ownerSpace(spaceId);
  if (!space) return false;
  const p_ticket = await ownerTicket("set_lock", space);
  const { data, error } = await supabase.rpc("set_space_lock", {
    p_code: space.code,
    p_owner_id: state.userId,
    p_locked: locked,
    ...(p_ticket !== null && { p_ticket }),
  });
  if (error || data !== true) return false;
  set({
    spaces: state.spaces.map((s) => (s.id === spaceId ? { ...s, isLocked: locked } : s)),
  });
  persistOfflineSnapshot();
  return true;
}

/** Owner-only: require host approval before new members can join. */
export async function setSpaceJoinApproval(
  spaceId: string,
  requireApproval: boolean,
): Promise<boolean> {
  const space = ownerSpace(spaceId);
  if (!space) return false;
  const p_ticket = await ownerTicket("set_approval", space);
  const { data, error } = await supabase.rpc("set_space_join_approval", {
    p_code: space.code,
    p_owner_id: state.userId,
    p_require: requireApproval,
    ...(p_ticket !== null && { p_ticket }),
  });
  if (error || data !== true) return false;
  set({
    spaces: state.spaces.map((s) =>
      s.id === spaceId ? { ...s, requireApproval: requireApproval } : s,
    ),
  });
  persistOfflineSnapshot();
  return true;
}

/** Owner-only: read-only mode (only the host can post — e.g. lab docs). */
export async function setSpaceReadonly(spaceId: string, readonly: boolean): Promise<boolean> {
  const space = ownerSpace(spaceId);
  if (!space) return false;
  const p_ticket = await ownerTicket("set_readonly", space);
  const { data, error } = await supabase.rpc("set_space_readonly", {
    p_code: space.code,
    p_owner_id: state.userId,
    p_readonly: readonly,
    ...(p_ticket !== null && { p_ticket }),
  });
  if (error || data !== true) return false;
  set({
    spaces: state.spaces.map((s) => (s.id === spaceId ? { ...s, isReadonly: readonly } : s)),
  });
  persistOfflineSnapshot();
  return true;
}

/** Owner-only: slow mode — members wait N seconds between sends (gap #13). */
export async function setSpaceSlowMode(spaceId: string, seconds: number): Promise<boolean> {
  const space = ownerSpace(spaceId);
  if (!space) return false;
  const p_ticket = await ownerTicket("set_slow_mode", space);
  const { data, error } = await supabase.rpc("set_space_slow_mode", {
    p_code: space.code,
    p_owner_id: state.userId,
    p_seconds: seconds,
    ...(p_ticket !== null && { p_ticket }),
  });
  if (error || data !== true) return false;
  set({
    spaces: state.spaces.map((s) => (s.id === spaceId ? { ...s, slowModeSeconds: seconds } : s)),
  });
  persistOfflineSnapshot();
  return true;
}

/** Owner-only: kick a user ID (bans + removes membership). */
export async function kickSpaceUser(spaceId: string, targetUserId: string): Promise<boolean> {
  const space = ownerSpace(spaceId);
  const target = (targetUserId ?? "").trim().toUpperCase();
  if (!space || !target) return false;
  if (target === state.userId) return false;
  const p_ticket = await ownerTicket("kick", space);
  const { data, error } = await supabase.rpc("kick_space_user", {
    p_code: space.code,
    p_owner_id: state.userId,
    p_target_user_id: target,
    ...(p_ticket !== null && { p_ticket }),
  });
  return !error && data === true;
}

/** Owner-only: lift a kick/ban. */
export async function unbanSpaceUser(spaceId: string, targetUserId: string): Promise<boolean> {
  const space = ownerSpace(spaceId);
  const target = (targetUserId ?? "").trim().toUpperCase();
  if (!space || !target) return false;
  const p_ticket = await ownerTicket("unban", space);
  const { data, error } = await supabase.rpc("unban_space_user", {
    p_code: space.code,
    p_owner_id: state.userId,
    p_target_user_id: target,
    ...(p_ticket !== null && { p_ticket }),
  });
  return !error && data === true;
}

type SpaceBan = { userId: string; bannedAt: number };

/** Owner-only: list kicked/banned user IDs. */
export async function getSpaceBans(spaceId: string): Promise<SpaceBan[]> {
  const space = ownerSpace(spaceId);
  if (!space) return [];
  const { data, error } = await supabase.rpc("get_space_bans", {
    p_code: space.code,
    p_owner_id: state.userId,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as { banned_user_id: string; banned_at: string }[])
    .filter((r) => typeof r.banned_user_id === "string")
    .map((r) => ({
      userId: r.banned_user_id,
      bannedAt: r.banned_at ? new Date(r.banned_at).getTime() : 0,
    }));
}

/** Retry decryption for a room after the user supplies its password. */
export async function unlockSpaceMessages(code: string, password: string): Promise<void> {
  const { setRoomPassword } = await import("./roomCrypto");
  setRoomPassword(code, password.trim());
  const space = state.spaces.find((s) => s.code === code);
  if (!space) return;
  // If this was a synthetic locked placeholder, swap in the real server row
  // (real uuid) so messages + reads attach to the correct id.
  try {
    const real = await fetchSpace(code, password.trim());
    if (real && real.id) {
      const oldIds = new Set(state.spaces.filter((s) => s.code === code).map((s) => s.id));
      set({
        spaces: state.spaces.filter((s) => s.code !== code).concat([real]),
        messages: state.messages.filter((m) => !oldIds.has(m.spaceId)),
        activeSpaceId:
          state.activeSpaceId && oldIds.has(state.activeSpaceId) ? real.id : state.activeSpaceId,
      });
    }
  } catch {
    /* wrong password — keep placeholder, messages stay locked */
  }
  const current = state.spaces.find((s) => s.code === code);
  if (!current) return;
  const fresh = await fetchMessages(code).catch((e: unknown) => {
    if (e instanceof Error && e.message.includes("SPACE_USER_BANNED")) return null;
    return [];
  });
  if (fresh === null) {
    dropBannedSpace(code);
    return;
  }
  const kept = state.messages.filter(
    (m) =>
      m.spaceId !== current.id &&
      !state.spaces.some((s) => s.code === code && s.id === m.spaceId && s.id !== current.id),
  );
  set({
    messages: [...kept.filter((m) => m.spaceId !== current.id), ...fresh],
  });
  persistOfflineSnapshot();
}

export function leaveSpace(spaceId: string): boolean {
  const space = state.spaces.find((s) => s.id === spaceId);
  if (space) {
    prefs.codes = prefs.codes.filter((c) => c !== space.code);
    savePrefs();
    // Leaving drops the room from MY ROOMS, recents and the restore key.
    forgetSpaceCode(space.code);
    try {
      clearRoomPassword(space.code);
    } catch {
      /* ignore */
    }
    // The server must forget our membership too, and the local tombstone
    // stops the membership sync from adopting a lingering row right back.
    void unregisterSpaceMember(space.code, state.userId || prefs.userId || "");
    markSpaceLeft(space.code);
  }
  set({
    spaces: state.spaces.filter((s) => s.id !== spaceId),
    messages: state.messages.filter((m) => m.spaceId !== spaceId),
    activeSpaceId: state.activeSpaceId === spaceId ? null : state.activeSpaceId,
  });
  persistOfflineSnapshot();
  return Boolean(space);
}

export async function deleteSpaceForEveryone(spaceId: string): Promise<boolean> {
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space || !state.userId || space.ownerId !== state.userId) return false;

  const p_ticket = await ownerTicket("delete_space", space);
  const { data, error } = await supabase.rpc("delete_space_for_everyone", {
    p_code: space.code,
    p_owner_id: state.userId,
    ...(p_ticket !== null && { p_ticket }),
  });
  if (error || data !== true) return false;
  return leaveSpace(spaceId);
}

export function setActiveSpace(spaceId: string | null) {
  set({ activeSpaceId: spaceId });
  const space = spaceId ? state.spaces.find((s) => s.id === spaceId) : null;
  if (space) markSpaceActive(space.code);
}

/**
 * Ask the open chat to scroll to + briefly highlight a message — the
 * jump-to-result action from Global Search. ChatPanel consumes the value
 * (via its `jumpMessageId` prop) and clears it once handled.
 */
export function requestMessageJump(messageId: string | null) {
  set({ jumpToMessageId: messageId });
}

/**
 * Global search across every Space this identity belongs to (the home-screen
 * search box). Server-side strpos match over plaintext rooms via the
 * search_messages RPC, merged with the decrypted in-memory copies so E2E
 * encrypted rooms remain findable. Hidden-for-me messages are excluded.
 * Offline (or RPC not yet deployed): in-memory hits only. Never throws.
 */
export async function globalSearch(query: string): Promise<Message[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const hidden = new Set(state.hiddenMessageIds);
  const memberIds = new Set(state.spaces.map((s) => s.id));
  const seen = new Set<string>();
  const results: Message[] = [];
  // Only plaintext is matchable: ciphertext (__enc1__.) is dropped both here
  // and in SQL — but decrypted copies of those messages live in state.messages.
  const matches = (t: string | undefined): t is string =>
    !!t && !t.startsWith("__enc1__.") && t.toLowerCase().includes(q);
  // Reports are owner-only markers; blocked people are invisible to us.
  const visible = (m: Message): boolean =>
    !m.text?.startsWith(REPORT_PREFIX) && !isUserBlocked(m.authorId);

  for (const m of state.messages) {
    if (
      memberIds.has(m.spaceId) &&
      !hidden.has(m.id) &&
      !isInClearedChat(m.spaceId, m.createdAt) &&
      visible(m) &&
      matches(m.text)
    ) {
      seen.add(m.id);
      results.push(m);
    }
  }

  try {
    const { data, error } = await supabase.rpc("search_messages", {
      p_query: query.trim(),
      p_user_id: state.userId,
      p_limit: 50,
    });
    if (!error && Array.isArray(data)) {
      for (const row of data as MessageRow[]) {
        const m = toMessage(row);
        if (
          seen.has(m.id) ||
          hidden.has(m.id) ||
          isInClearedChat(m.spaceId, m.createdAt) ||
          !visible(m) ||
          !matches(m.text)
        )
          continue;
        seen.add(m.id);
        results.push(m);
      }
    }
  } catch {
    /* offline / RPC unavailable: in-memory hits only */
  }

  results.sort((a, b) => b.createdAt - a.createdAt);
  return results;
}

/**
 * Gap F: full-history search inside ONE space. The in-chat box only
 * filters messages already loaded, so older matches come from here —
 * same plaintext-only rule as globalSearch (ciphertext isn't matchable
 * server-side; decrypted copies live in state.messages and are matched
 * locally by the caller). Offline / RPC unavailable: empty, and the
 * caller keeps its in-memory results.
 */
export async function searchSpaceMessages(spaceId: string, query: string): Promise<Message[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2 || !spaceId) return [];

  const hidden = new Set(state.hiddenMessageIds);
  const results: Message[] = [];
  const matches = (t: string | undefined): t is string =>
    !!t && !t.startsWith("__enc1__.") && t.toLowerCase().includes(q);
  const visible = (m: Message): boolean =>
    !m.text?.startsWith(REPORT_PREFIX) && !isUserBlocked(m.authorId);

  try {
    const { data, error } = await supabase.rpc("search_messages", {
      p_query: query.trim(),
      p_user_id: state.userId,
      p_limit: 50,
      p_space_id: spaceId,
    });
    if (!error && Array.isArray(data)) {
      for (const row of data as MessageRow[]) {
        const m = toMessage(row);
        if (
          hidden.has(m.id) ||
          isInClearedChat(m.spaceId, m.createdAt) ||
          !visible(m) ||
          !matches(m.text)
        )
          continue;
        results.push(m);
      }
    }
  } catch {
    /* offline / RPC unavailable: in-memory hits only */
  }
  return results;
}

async function insertMessage(msg: Omit<Message, "id" | "createdAt" | "authorId" | "authorName">) {
  const space = state.spaces.find((s) => s.id === msg.spaceId);
  if (!space) return false;

  // Gap #13: local slow-mode gate — mirrors the server's SLOW_MODE rule so
  // nothing slips in while the countdown runs, INCLUDING the offline queue
  // (a rejected flush would stall every later send). Server stays the
  // authority; this only saves the round trip.
  const slowMs = (space.slowModeSeconds ?? 0) * 1000;
  if (slowMs > 0 && space.ownerId !== state.userId) {
    const since = Date.now() - (lastOwnSendAt[`${msg.spaceId}:${state.userId}`] ?? 0);
    if (since < slowMs) {
      lastSendError = "SLOW_MODE";
      lastSendSlowWait = Math.max(1, Math.ceil((slowMs - since) / 1000));
      return false;
    }
  }

  // Offline: queue plain text (chat, polls, votes, thread replies) locally
  // and report success — flushOutbox sends them on reconnect. Attachments
  // (dataUrl blobs) need the network and correctly report failure.
  const queueableOffline =
    msg.kind === "text" && msg.dataUrl === undefined && typeof msg.text === "string";
  if (queueableOffline && isOffline()) {
    return queueOfflineTextMessage({
      spaceId: msg.spaceId,
      text: msg.text as string,
      ...(msg.threadParentId !== undefined && { threadParentId: msg.threadParentId }),
      ...(msg.replyToId !== undefined && { replyToId: msg.replyToId }),
    });
  }

  // Wire encoding: the RPC rejects non-classic kinds, so location & P2P
  // invites travel inside the legacy text/file columns (see markers above).
  let wireKind: string = msg.kind;
  let wireText = msg.text;
  let wireFileName = msg.fileName;
  let wireFileSize = msg.fileSize;
  let wireMimeType = msg.mimeType;

  if (msg.kind === "p2p_file") {
    if (!msg.p2pTransferId) return false;
    wireKind = "file";
    wireText = `${P2P_MARKER}${msg.p2pTransferId}|${msg.p2pFileSize ?? 0}|${msg.p2pMimeType ?? "application/octet-stream"}`;
    wireFileName = msg.p2pFileName ?? msg.fileName;
    // The real byte size rides in the marker: the server caps file_size at 20MB,
    // but P2P streams never touch server storage so any size is allowed.
    wireFileSize = undefined;
    wireMimeType = msg.p2pMimeType ?? msg.mimeType;
  } else if (msg.kind === "location") {
    if (msg.latitude === undefined || msg.longitude === undefined) return false;
    wireKind = "text";
    wireText = `${LOCATION_MARKER}${msg.latitude},${msg.longitude}|${msg.locationName ?? ""}`;
  }

  // Relations travel in real columns (reply_to / thread_parent_id). The text
  // marker is only re-emitted for legacy messages whose relation was itself
  // parsed from it — their edits replace the text wholesale.
  if (msg.threadParentId && msg.threadFromMarker) {
    wireText = `${wireText ?? ""}${THREAD_MARKER}${msg.threadParentId}`;
  }

  // Client-side encryption: text payloads AND binary attachments are AES-GCM
  // sealed with the room key BEFORE they hit Supabase, so the DB only ever
  // sees ciphertext. Attachments are sealed as raw bytes so the wire stays
  // ~the same length as the plaintext data URL (the server caps data_url at
  // 18M chars). The __enc1__ prefix marks ciphertext for readers; legacy
  // plaintext attachments keep working because decryption keys off it.
  let wireDataUrl = msg.dataUrl;
  try {
    if (wireText !== undefined && wireKind === "text") {
      const { encryptRoomText, getRoomPassword } = await import("./roomCrypto");
      wireText = await encryptRoomText(wireText, space.code, getRoomPassword(space.code));
    }
    if (wireDataUrl?.startsWith("data:")) {
      const { encryptRoomDataUrl, getRoomPassword } = await import("./roomCrypto");
      wireDataUrl = await encryptRoomDataUrl(wireDataUrl, space.code, getRoomPassword(space.code));
    }
  } catch {
    return false;
  }

  try {
    const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(space.code).trim();
    const p_password_hash = pw ? await hashRoomPassword(pw) : null;
    // Phase 2: sign the exact wire payload (best-effort; null on legacy devices).
    let p_sig: string | null = null;
    try {
      p_sig = await signWireMessage({
        code: space.code,
        authorId: state.userId,
        kind: wireKind,
        ...(wireText !== undefined && { wireText }),
        ...(wireDataUrl !== undefined && { dataUrl: wireDataUrl }),
        ...(wireFileName !== undefined && { fileName: wireFileName }),
        forwarded: msg.forwarded ?? false,
      });
    } catch {
      p_sig = null;
    }
    const { data, error } = await supabase.rpc("send_space_message", {
      p_code: space.code,
      p_author_id: state.userId,
      p_author_name: state.displayName,
      p_kind: wireKind,
      ...(wireText !== undefined && { p_text: wireText }),
      ...(wireDataUrl !== undefined && { p_data_url: wireDataUrl }),
      ...(wireFileName !== undefined && { p_file_name: wireFileName }),
      ...(wireFileSize !== undefined && { p_file_size: wireFileSize }),
      ...(wireMimeType !== undefined && { p_mime_type: wireMimeType }),
      p_forwarded: msg.forwarded ?? false,
      ...(msg.replyToId !== undefined && { p_reply_to: msg.replyToId }),
      ...(msg.threadParentId !== undefined && { p_thread_parent_id: msg.threadParentId }),
      // Only ever sent for a view-once message, so every ordinary send keeps
      // working against the pre-migration signature (see the migration header).
      ...(msg.viewOnce && { p_view_once: true }),
      ...(p_password_hash !== null && { p_password_hash }),
      ...(p_sig !== null && { p_sig }),
    });
    const row = (Array.isArray(data) ? data[0] : data) as MessageRow | null;
    if (error || !row) {
      const errMsg = error?.message ?? "";
      // A "function not found" can only happen on a view-once send (that is
      // the sole call carrying p_view_once) — name the real fix instead of
      // showing a generic "check your connection" failure.
      lastSendError = error
        ? msg.viewOnce && /Could not find the function|PGRST202/.test(errMsg)
          ? "VIEW_ONCE_UNAVAILABLE"
          : (classifySendError(errMsg) ?? "SEND_FAILED")
        : null;
      // Gap #13: the server says how long is left — remember it so the
      // local gate mirrors the real window (e.g. after switching devices).
      if (errMsg.includes("SLOW_MODE")) {
        const secs = parseInt(errMsg.split("SLOW_MODE")[1] ?? "", 10);
        lastSendSlowWait = Number.isFinite(secs) && secs > 0 ? secs : 1;
        const winMs = (space.slowModeSeconds ?? 0) * 1000;
        if (winMs > 0) {
          lastOwnSendAt[`${msg.spaceId}:${state.userId}`] =
            Date.now() - Math.max(0, winMs - lastSendSlowWait * 1000);
        }
      }
      return false;
    }

    const saved = await decryptIfNeeded(toMessage(row), space.code);
    // Own just-signed messages are verified by construction.
    if (p_sig && row.sig === p_sig) saved.verified = true;
    if (!state.messages.some((m) => m.id === saved.id)) {
      set({ messages: [...state.messages, saved] });
    }
    persistOfflineSnapshot();
    // Gap #13: the server accepted this send — start my slow-mode window.
    lastOwnSendAt[`${msg.spaceId}:${state.userId}`] = Date.now();
    // Hand the created row back: callers only truth-test it, and the send
    // toast needs the id to offer an "Undo" (unsend) window.
    return saved;
  } catch {
    // Network dropped mid-send: queue text so it isn't lost, fail attachments.
    if (queueableOffline) {
      return queueOfflineTextMessage({
        spaceId: msg.spaceId,
        text: msg.text as string,
        ...(msg.threadParentId !== undefined && { threadParentId: msg.threadParentId }),
      });
    }
    return false;
  }
}

/** Machine-readable reason for the last failed send (UI toasts). */
let lastSendError: string | null = null;
export function getLastSendError(): string | null {
  return lastSendError;
}

/** Gap #13: my last server-accepted send per space+identity (local gate). */
const lastOwnSendAt: Record<string, number> = {};
/** Gap #13: seconds the server told us to wait on the last SLOW_MODE reject. */
let lastSendSlowWait = 0;
export function getLastSendSlowWait(): number {
  return lastSendSlowWait;
}

function classifySendError(msg: string): string | null {
  if (msg.includes("SLOW_MODE")) return "SLOW_MODE";
  if (msg.includes("SPACE_READ_ONLY")) return "SPACE_READ_ONLY";
  if (msg.includes("SPACE_USER_BANNED")) return "SPACE_USER_BANNED";
  if (msg.includes("SPACE_LOCKED")) return "SPACE_LOCKED";
  if (msg.includes("SPACE_PASSWORD_REQUIRED")) return "SPACE_PASSWORD_REQUIRED";
  if (msg.includes("SPACE_PASSWORD_INVALID")) return "SPACE_PASSWORD_INVALID";
  return null;
}

export async function sendMessage(
  msg: Omit<Message, "id" | "createdAt" | "authorId" | "authorName">,
) {
  lastSendError = null;
  lastSendSlowWait = 0;
  return insertMessage(msg);
}

export async function forwardMessage(message: Message, spaceId: string) {
  if (message.locked) return false;
  // Never forward raw ciphertext: only decrypted plaintext is re-encrypted for the target room.
  if (message.text?.startsWith("__enc1__.")) return false;
  // A consumed view-once message has nothing left to forward, and a fresh
  // copy stays view-once — privacy doesn't expire on forward.
  if (message.viewOnce && !message.dataUrl) return false;
  return insertMessage({
    spaceId,
    kind: message.kind,
    ...(message.text !== undefined && { text: message.text }),
    ...(message.dataUrl !== undefined && { dataUrl: message.dataUrl }),
    ...(message.fileName !== undefined && { fileName: message.fileName }),
    ...(message.fileSize !== undefined && { fileSize: message.fileSize }),
    ...(message.mimeType !== undefined && { mimeType: message.mimeType }),
    ...(message.latitude !== undefined && { latitude: message.latitude }),
    ...(message.longitude !== undefined && { longitude: message.longitude }),
    ...(message.locationName !== undefined && { locationName: message.locationName }),
    ...(message.p2pTransferId !== undefined && { p2pTransferId: message.p2pTransferId }),
    ...(message.p2pFileName !== undefined && { p2pFileName: message.p2pFileName }),
    ...(message.p2pFileSize !== undefined && { p2pFileSize: message.p2pFileSize }),
    ...(message.p2pMimeType !== undefined && { p2pMimeType: message.p2pMimeType }),
    ...(message.viewOnce && { viewOnce: true }),
    forwarded: true,
  });
}

export async function editMessage(messageId: string, spaceId: string, text: string) {
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space) return null;
  let wireText = text.trim();
  let pwHash: string | null = null;
  try {
    const { encryptRoomText, getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(space.code).trim();
    wireText = await encryptRoomText(wireText, space.code, getRoomPassword(space.code));
    pwHash = pw ? await hashRoomPassword(pw) : null;
  } catch {
    return null;
  }
  let p_sig: string | null = null;
  try {
    p_sig = await signWireMessage({
      code: space.code,
      authorId: state.userId,
      kind: "text",
      wireText,
      forwarded: false,
    });
  } catch {
    p_sig = null;
  }
  const { data, error } = await supabase.rpc("edit_space_message", {
    p_code: space.code,
    p_message_id: messageId,
    p_author_id: state.userId,
    p_text: wireText,
    ...(pwHash !== null && { p_password_hash: pwHash }),
    ...(p_sig !== null && { p_sig }),
  });
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as MessageRow | null;
  if (!row) return null;
  const edited = await decryptIfNeeded(toMessage(row), space.code);
  if (p_sig && row.sig === p_sig) edited.verified = true;
  set({ messages: state.messages.map((item) => (item.id === edited.id ? edited : item)) });
  persistOfflineSnapshot();
  return edited;
}

export async function deleteMessage(messageId: string, spaceId: string) {
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space) return false;
  const { hashRoomPassword, getRoomPassword } = await import("./roomCrypto");
  const pw = getRoomPassword(space.code).trim();
  const pwHash = pw ? await hashRoomPassword(pw) : null;
  const { data, error } = await supabase.rpc("delete_space_message", {
    p_code: space.code,
    p_message_id: messageId,
    p_author_id: state.userId,
    ...(pwHash !== null && { p_password_hash: pwHash }),
  });
  if (error || data !== true) return false;
  set({ messages: state.messages.filter((item) => item.id !== messageId) });
  persistOfflineSnapshot();
  return true;
}

/** Outcome of a single view-once open attempt. */
type ViewOnceOpenResult =
  /** The view was recorded — `url` is live for this one and only view. */
  | { status: "opened"; url: string }
  /** This user already opened it (here or on another device): nothing to show. */
  | { status: "already" }
  /** The room could not be reached, or the consume RPC is unavailable. */
  | { status: "error" };

/**
 * Opens a view-once photo/video for the local user — exactly once, ever.
 *
 * `consume_view_once` records the viewer in `messages.viewed_by` BEFORE
 * handing anything back, so the same payload can never be opened again from
 * any device. Once every current member has opened it the server also erases
 * the payload from the row.
 *
 * The local copy is dropped from state (and therefore from the offline
 * snapshot) the moment the view is recorded.
 */
export async function consumeViewOnce(
  spaceId: string,
  messageId: string,
): Promise<ViewOnceOpenResult> {
  const space = state.spaces.find((item) => item.id === spaceId);
  const message = state.messages.find((item) => item.id === messageId);
  if (!space || !message) return { status: "error" };

  // Nothing left to show locally (already opened, or it was never here).
  const localUrl = message.dataUrl;
  if (!message.viewOnce || !localUrl) return { status: "already" };
  // The sender's copy is a receipt — it can never be opened, by anyone.
  if (message.authorId === state.userId) return { status: "error" };
  if (message.viewedBy?.includes(state.userId)) return { status: "already" };

  try {
    const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(space.code).trim();
    const p_password_hash = pw ? await hashRoomPassword(pw) : null;
    const { data, error } = await supabase.rpc("consume_view_once", {
      p_code: space.code,
      p_message_id: messageId,
      p_reader_id: state.userId,
      ...(p_password_hash !== null && { p_password_hash }),
    });
    if (error) return { status: "error" };
    // '' = refused (already opened elsewhere / not view-once). Any other
    // answer — including null, when the payload was already erased
    // server-side — means this view is recorded: show the local copy.
    if (data === "") return { status: "already" };
    markViewOnceOpened(messageId);
    return { status: "opened", url: localUrl };
  } catch {
    return { status: "error" };
  }
}

/** Stamps the local user as a viewer and drops the payload from state. */
function markViewOnceOpened(messageId: string): void {
  const userId = state.userId;
  const next = state.messages.map((item) => {
    if (item.id !== messageId) return item;
    const { dataUrl: _consumed, ...rest } = item;
    return {
      ...rest,
      viewedBy: [...new Set([...(item.viewedBy ?? []), userId])],
    };
  });
  set({ messages: next });
  persistOfflineSnapshot();
}

/**
 * Toggle the local user's reaction on a message (server-backed, synced to
 * every member and across devices). Optimistically updates the store; returns
 * true = reaction now present, false = removed, null = call failed.
 */
export async function toggleSpaceReaction(
  messageId: string,
  spaceId: string,
  emoji: string,
): Promise<boolean | null> {
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space) return null;
  const { hashRoomPassword, getRoomPassword } = await import("./roomCrypto");
  const pw = getRoomPassword(space.code).trim();
  const pwHash = pw ? await hashRoomPassword(pw) : null;
  const { data, error } = await supabase.rpc("toggle_space_message_reaction", {
    p_code: space.code,
    p_message_id: messageId,
    p_emoji: emoji,
    p_user_id: state.userId || prefs.userId || "",
    ...(pwHash !== null && { p_password_hash: pwHash }),
  });
  if (error || typeof data !== "boolean") return null;
  const present = data;
  set({
    messages: state.messages.map((item) => {
      if (item.id !== messageId) return item;
      const reactions = { ...(item.reactions ?? {}) };
      const cur = reactions[emoji] ?? { count: 0, mine: false, users: [] as string[] };
      const nextCount = present
        ? cur.count + (cur.mine ? 0 : 1)
        : Math.max(0, cur.count - (cur.mine ? 1 : 0));
      if (nextCount <= 0) delete reactions[emoji];
      else {
        // Keep the reactor id list in step with the count so "see who
        // reacted" stays accurate before the next server sync.
        const uid = state.userId || prefs.userId || "";
        const base = cur.users ?? [];
        const users = present
          ? uid && !base.includes(uid)
            ? [...base, uid]
            : base
          : base.filter((id) => id !== uid);
        reactions[emoji] = { count: nextCount, mine: present, users };
      }
      return { ...item, reactions };
    }),
  });
  persistOfflineSnapshot();
  return present;
}

/**
 * Pin (messageId) or unpin (null) a message for the whole Space. The pin is
 * stored on the Space row, so every member sees the same pinned banner.
 */
export async function setSpacePinnedMessage(
  spaceId: string,
  messageId: string | null,
): Promise<boolean> {
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space) return false;
  const { hashRoomPassword, getRoomPassword } = await import("./roomCrypto");
  const pw = getRoomPassword(space.code).trim();
  const pwHash = pw ? await hashRoomPassword(pw) : null;
  const { error } = await supabase.rpc("pin_space_message", {
    p_code: space.code,
    p_message_id: messageId,
    p_user_id: state.userId || prefs.userId || "",
    ...(pwHash !== null && { p_password_hash: pwHash }),
  });
  if (error) return false;
  set({
    spaces: state.spaces.map((item) =>
      item.id === spaceId ? { ...item, pinnedMessageId: messageId } : item,
    ),
  });
  persistOfflineSnapshot();
  return true;
}

/**
 * Persists a Space's auto-destruct (disappearing messages) policy. The choice
 * is server-backed so every member's device enforces the same window; a
 * tighter policy hides already-expired messages immediately.
 */
export async function setSpaceRetention(
  spaceId: string,
  retention: SpaceRetention,
): Promise<boolean> {
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space) return false;
  const prev = space.retention ?? "off";
  // Optimistic: the menu reflects the choice before the round-trip.
  set({
    spaces: state.spaces.map((item) => (item.id === spaceId ? { ...item, retention } : item)),
  });
  try {
    const { hashRoomPassword, getRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(space.code).trim();
    const pwHash = pw ? await hashRoomPassword(pw) : null;
    const { error } = await supabase.rpc("set_space_retention", {
      p_code: space.code,
      p_retention: retention,
      p_user_id: state.userId || prefs.userId || "",
      ...(pwHash !== null && { p_password_hash: pwHash }),
    });
    if (error) throw new Error(error.message);
    set({ messages: filterRetained(state.messages) });
    persistOfflineSnapshot();
    return true;
  } catch {
    set({
      spaces: state.spaces.map((item) =>
        item.id === spaceId ? { ...item, retention: prev } : item,
      ),
    });
    return false;
  }
}

/** Space ids with no history older than what's loaded (stops scroll-up fetches). */
const exhaustedOlder = new Set<string>();

/**
 * Loads the previous page of history for a Space (scroll-up pagination).
 * Returns how many NEW messages were added; 0 means no older history remains
 * (or the call failed). Safe to call repeatedly — exhausted Spaces short-circuit
 * without touching the network.
 */
export async function loadOlderMessages(spaceId: string): Promise<number> {
  if (exhaustedOlder.has(spaceId)) return 0;
  const space = state.spaces.find((item) => item.id === spaceId);
  if (!space) return 0;
  const loaded = state.messages.filter((m) => m.spaceId === spaceId && !m.queued);
  if (loaded.length === 0) return 0;
  const oldest = loaded.reduce((min, m) => Math.min(min, m.createdAt), Number.POSITIVE_INFINITY);
  const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
  const pw = getRoomPassword(space.code).trim();
  const p_password_hash = pw ? await hashRoomPassword(pw) : null;
  const p_user_id = state.userId || prefs.userId || "";
  const { data, error } = await supabase.rpc("get_space_messages_before", {
    p_code: space.code,
    p_before: new Date(oldest).toISOString(),
    ...(p_password_hash !== null && { p_password_hash }),
    p_user_id,
  });
  if (error) return 0;
  const rawRows = (data ?? []) as MessageRow[];
  // A short page means we reached the start of history (retention window).
  if (rawRows.length < 100) exhaustedOlder.add(spaceId);
  // The widened 30-day fetch can outrun a tighter per-Space policy — drop
  // rows that are already past their Space's auto-destruct window.
  const now = Date.now();
  const rows = rawRows.filter(
    (r) => new Date(r.created_at).getTime() >= cutoffFor(r.space_id, now),
  );
  const existingIds = new Set(loaded.map((m) => m.id));
  const decoded = await Promise.all(rows.map((r) => decryptIfNeeded(toMessage(r), space.code)));
  const freshRows: MessageRow[] = [];
  const fresh: Message[] = [];
  rows.forEach((r, i) => {
    const msg = decoded[i];
    if (msg && !existingIds.has(msg.id)) {
      freshRows.push(r);
      fresh.push(msg);
    }
  });
  if (fresh.length === 0) {
    exhaustedOlder.add(spaceId);
    return 0;
  }
  await attachVerification(space.code, freshRows, fresh);
  await attachReactions(space.code, fresh, p_password_hash, p_user_id);
  const others = state.messages.filter((m) => m.spaceId !== spaceId || m.queued);
  const spaceMessages = [...loaded, ...fresh].sort((a, b) => a.createdAt - b.createdAt);
  set({ messages: [...others, ...spaceMessages] });
  persistOfflineSnapshot();
  return fresh.length;
}

/* ---------- helpers ---------- */

const PHOTO_HD_KEY = "heymamaey.photoHd";

/** Gap G: are picked photos sent at HD quality? Device pref (like theme). */
export function isPhotoHd(): boolean {
  try {
    return localStorage.getItem(PHOTO_HD_KEY) === "true";
  } catch {
    return false;
  }
}

export function setPhotoHd(on: boolean): void {
  try {
    if (on) localStorage.setItem(PHOTO_HD_KEY, "true");
    else localStorage.removeItem(PHOTO_HD_KEY);
  } catch {
    /* ignore */
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type.startsWith("image/") && !file.type.includes("svg") && file.size > 800 * 1024) {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement("canvas");
        // One draw helper for both qualities: cap the long side, then encode.
        const draw = (maxW: number, maxH: number, quality: number): string | null => {
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxW) {
              height = Math.round((height * maxW) / width);
              width = maxW;
            }
          } else {
            if (height > maxH) {
              width = Math.round((width * maxH) / height);
              height = maxH;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) return null;
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL("image/jpeg", quality);
        };
        // Gap G: HD keeps up to 4096px at q0.92 (sharp text/screenshots);
        // standard stays 1920×1080 q0.85. The server caps a send at 18.1M
        // dataURL chars — an HD encode that would blow it (or a missing
        // canvas) falls back to standard, then to a raw read.
        let out: string | null = null;
        if (isPhotoHd()) {
          out = draw(4096, 4096, 0.92);
          if (out && out.length > 17_000_000) out = null;
        }
        if (!out) out = draw(1920, 1080, 0.85);
        if (out) {
          resolve(out);
          return;
        }
        // Fallback to direct read
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      };
      img.src = url;
      return;
    }

    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function markSpaceAsRead(spaceId: string) {
  if (!spaceId) return;
  // Opening the chat clears a manual "mark as unread".
  const opened = state.spaces.find((s) => s.id === spaceId);
  if (opened && state.unreadMarked.includes(opened.code)) {
    const remaining = state.unreadMarked.filter((c) => c !== opened.code);
    set({ unreadMarked: remaining });
    saveStringList(UNREAD_MARKED_KEY, remaining);
  }
  // Cover client/server clock skew: never stamp an earlier time than the
  // newest message we already hold for this space, or it would stay
  // "unread" forever after a reload.
  let newest = 0;
  for (const m of state.messages) {
    if (m.spaceId === spaceId && m.createdAt > newest) newest = m.createdAt;
  }
  const next = {
    ...state.readTimestamps,
    [spaceId]: Math.max(Date.now(), newest),
  };
  set({ readTimestamps: next });
  saveReadTimestamps(next);
}

/**
 * One tap clears every badge: stamp every space read in a single state
 * update (also clears manual "mark as unread" flags). Local-only on purpose
 * — no per-room RPC loop, and badges are computed from these timestamps.
 */
export function markAllSpacesAsRead() {
  const newestBySpace = new Map<string, number>();
  for (const m of state.messages) {
    const cur = newestBySpace.get(m.spaceId) ?? 0;
    if (m.createdAt > cur) newestBySpace.set(m.spaceId, m.createdAt);
  }
  const stamp = Date.now();
  const next: Record<string, number> = { ...state.readTimestamps };
  for (const s of state.spaces) {
    next[s.id] = Math.max(next[s.id] ?? 0, stamp, newestBySpace.get(s.id) ?? 0);
  }
  set({ readTimestamps: next, unreadMarked: [] });
  saveReadTimestamps(next);
  saveStringList(UNREAD_MARKED_KEY, []);
}

export async function markSpaceMessagesRead(spaceCode: string, readerId: string): Promise<boolean> {
  const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
  const pw = getRoomPassword(spaceCode).trim();
  const pwHash = pw ? await hashRoomPassword(pw) : null;
  const { error } = await supabase.rpc("mark_space_messages_read", {
    p_code: spaceCode,
    p_reader_id: readerId,
    ...(pwHash !== null && { p_password_hash: pwHash }),
  });
  return !error;
}

/**
 * Gap M: stamp THIS device as having received every incoming message in the
 * room (batched, idempotent server-side). Called by the app shell whenever
 * unstamped incoming messages are in memory — chat open or not — so the
 * sender's ✓ flips to ✓✓ the moment the message lands on a device.
 */
export async function markSpaceMessagesDelivered(
  spaceCode: string,
  delivererId: string,
): Promise<boolean> {
  if (!spaceCode || !delivererId) return false;
  try {
    const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(spaceCode).trim();
    const pwHash = pw ? await hashRoomPassword(pw) : null;
    const { error } = await supabase.rpc("mark_space_messages_delivered", {
      p_code: spaceCode,
      p_deliverer_id: delivererId,
      ...(pwHash !== null && { p_password_hash: pwHash }),
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Per-member read times for ONE message (the Message Info dialog polls this
 * while open — the message list poll only streams rows newer than the last
 * fetch, so old messages' receipts would never refresh through it).
 * Sorted oldest-first; empty on any error (the dialog then shows
 * "Not read yet" rather than failing loudly).
 */
/**
 * Gap B: `null` means the load FAILED — callers must not render it as
 * "nobody has read it" (an empty array genuinely means no readers yet).
 */
export async function fetchMessageReadBy(
  spaceCode: string,
  messageId: string,
): Promise<Array<{ readerId: string; readAt: number }> | null> {
  try {
    const { getRoomPassword, hashRoomPassword } = await import("./roomCrypto");
    const pw = getRoomPassword(spaceCode).trim();
    const pwHash = pw ? await hashRoomPassword(pw) : null;
    const { data, error } = await supabase.rpc("get_message_read_by", {
      p_code: spaceCode,
      p_message_id: messageId,
      ...(pwHash !== null && { p_password_hash: pwHash }),
    });
    if (error) return null;
    const rows = (data ?? []) as Array<{ reader_id: string; read_at: string }>;
    return rows
      .map((row) => ({ readerId: row.reader_id, readAt: new Date(row.read_at).getTime() }))
      .filter((row) => Boolean(row.readerId) && Number.isFinite(row.readAt))
      .sort((a, b) => a.readAt - b.readAt);
  } catch {
    return null;
  }
}

export function getUnreadCount(
  spaceId: string,
  messages: Message[],
  userId: string,
  readTimestamps: Record<string, number> = {},
): number {
  if (!spaceId) return 0;
  const lastRead = readTimestamps[spaceId] || 0;
  const count = messages.filter(
    (m) =>
      m.spaceId === spaceId &&
      m.authorId !== userId &&
      m.createdAt > lastRead &&
      // Hidden control messages (game moves, round results, reports) never
      // flash the badge — poll votes are already filtered upstream — and
      // blocked people never light up the badge either.
      !m.text?.startsWith(REPORT_PREFIX) &&
      !isUserBlocked(m.authorId) &&
      !isGameControl(m.text) &&
      !isDrawGuessControl(m.text),
  ).length;
  if (count > 0) return count;
  // A manual "mark as unread" keeps the badge alive even when everything is
  // read — it clears the moment the chat is opened (markSpaceAsRead).
  const space = state.spaces.find((s) => s.id === spaceId);
  if (space && state.unreadMarked.includes(space.code)) return 1;
  return 0;
}

/* ---------- Permanent Access Key & Identity Restore ---------- */

const EPHEMERAL_KEY = "heymamaey.ephemeral";

/** True when this browser must forget the identity after the tab closes. */
export function isEphemeralDevice(): boolean {
  try {
    return localStorage.getItem(EPHEMERAL_KEY) === "true";
  } catch {
    return false;
  }
}

export function setEphemeralDevice(on: boolean) {
  try {
    if (on) localStorage.setItem(EPHEMERAL_KEY, "true");
    else localStorage.removeItem(EPHEMERAL_KEY);
  } catch {
    /* ignore */
  }
}

function wipeStoredIdentity() {
  // Gap A: dynamic sweep FIRST. The fixed list below predates later keys
  // (offline cache, outbox, block list, room passwords, linked-device flag,
  // star list, per-chat wallpapers…), and EVERY wipe path — erase identity,
  // shared-device close, linked-device logout, delete account — must drop
  // them all. The allowlist inside keeps device prefs (theme, language…).
  sweepIdentityStorage();
  try {
    window.localStorage.removeItem(PREFS_KEY);
    window.localStorage.removeItem(READ_KEY);
    window.localStorage.removeItem(HIDDEN_KEY);
    // MY ROOMS is identity-scoped: a fresh/shared-device identity must not
    // inherit the previous user's pins, recents or (legacy) restore target.
    window.localStorage.removeItem(SPACE_PINS_KEY);
    window.localStorage.removeItem(ARCHIVED_CHATS_KEY);
    window.localStorage.removeItem(MUTED_CHATS_KEY);
    window.localStorage.removeItem(LEGACY_MUTED_SPACES_KEY);
    window.localStorage.removeItem(UNREAD_MARKED_KEY);
    window.localStorage.removeItem(RECENT_SPACES_KEY);
    window.localStorage.removeItem(LAST_SPACE_KEY);
    // Custom wallpapers are real photos — they die with the identity too.
    window.localStorage.removeItem("heymamaey.customWallpapers.v1");
    // Link previews remember which pages you were sent — same story.
    window.localStorage.removeItem("heymamaey.linkPreviews.v1");
    // Drafts quote real message text — they die with the identity too.
    clearDrafts();
    clearRecentEmojis();
    clearQuickReplies();
    clearReminders();
    clearChatTones();
    clearChatColors();
    clearMentionOnly();
    clearScheduled();
    // Contact photos are real pictures of people — they die with the
    // identity too (contacts themselves stay, per the list above).
    clearContactPhotos();
    // Our own profile photo is published under THIS identity's code — a
    // fresh identity must start with no picture (server copy: gone with
    // the old code, nobody references it any more).
    clearProfilePhotos();
    // Same for the About line: it is published under the old identity's
    // code, which a fresh identity never references again.
    clearProfileAbouts();
    // Broadcast history quotes real message text — it dies too.
    clearBroadcastLog();
    // The Note to self pointer names a space of THIS identity — a fresh
    // identity must start with no note space (the button makes a new one).
    clearSelfSpace();
    // Live-location updates are signed by THIS identity's key — a fresh
    // identity can never resume them.
    clearLiveShares();
    // Meet-blocked strangers are names of people THIS identity met — a
    // fresh identity starts with nobody blocked.
    clearMeetBlocklist();
    // The away message is a promise THIS identity made — a fresh identity
    // starts silent.
    clearAwayMessage();
  } catch {
    /* ignore */
  }
}

let ephemeralListenerAttached = false;
let onlineListenerAttached = false;
let visibleListenerAttached = false;
let dbPushAttached = false;

/** Irreversibly forgets this device's identity key (app preferences are kept). */
export function forgetIdentity() {
  if (typeof window === "undefined") return;
  wipeStoredIdentity();
  prefs = { userId: "", displayName: "You", codes: [], permanentKey: "" };
  hydrated = false;
  try {
    clearIdentityKey();
    clearContacts();
  } catch {
    /* ignore */
  }
  set({
    userId: "",
    displayName: "You",
    spaces: [],
    messages: [],
    activeSpaceId: null,
    jumpToMessageId: null,
    typingMap: {},
    readTimestamps: {},
    hiddenMessageIds: [],
    clearedChats: {},
    pinnedCodes: [],
    favoriteCodes: [],
    archivedCodes: [],
    mutedUntil: {},
    unreadMarked: [],
    recents: [],
    // Gap A: the block list is identity-scoped — a fresh identity must not
    // inherit the previous account's blocks (hydrate reloads from the now
    // swept key, but this resets the in-memory copy immediately).
    blockedUsers: {},
  });
}

export function getPermanentKey(): string {
  loadPrefs();
  return prefs.permanentKey || "";
}

/* ---------- Gap #12: delete account (device + server) ---------- */

/**
 * Device preferences that survive an account deletion — they belong to the
 * PHONE, not to the identity (theme, language, lock…). Everything else
 * starting with `heymamaey.` is identity-scoped and gets swept: offline
 * cache, outbox, block list, room passwords/PINs, contacts, drafts, the
 * push token, linked-device flag…
 */
const DEVICE_PREF_PREFIXES = [
  "heymamaey.theme",
  "heymamaey.accent",
  "heymamaey.appLang",
  "heymamaey.density",
  "heymamaey.textSize",
  "heymamaey.sounds",
  "heymamaey.typing",
  "heymamaey.readReceipts",
  "heymamaey.notifications",
  "heymamaey.mobileBar",
  "heymamaey.dataSaver",
  "heymamaey.autoDownload", // media auto-download: always / wifi / never
  "heymamaey.linkPreview", // gap I: link previews on/off
  "heymamaey.ephemeral",
  "heymamaey.translateTarget",
  "heymamaey.wallpaper",
  "heymamaey.photoHd", // gap G: photo upload quality choice
  "heymamaey.lock", // lock.v1 / lock.state / lock.vault (app lock family)
];

/**
 * Remove every local key the old identity owned. Dynamic sweep (not a
 * hard-coded list) so keys added by future features are covered too —
 * the allowlist above is what keeps device preferences alive.
 */
function sweepIdentityStorage(): void {
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("heymamaey.")) continue;
      if (DEVICE_PREF_PREFIXES.some((p) => key.startsWith(p))) continue;
      doomed.push(key);
    }
    for (const key of doomed) localStorage.removeItem(key);
    const sessionDoomed: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith("heymamaey.")) sessionDoomed.push(key);
    }
    for (const key of sessionDoomed) sessionStorage.removeItem(key);
  } catch {
    /* storage may be unavailable — forgetIdentity still runs */
  }
}

function friendlyDeleteError(message: string): string {
  if (/deleted/i.test(message)) return "This account was already deleted.";
  if (/Wrong key/i.test(message)) return "This device no longer matches that account.";
  if (/Missing identity/i.test(message)) return "No account found on this device.";
  return "Couldn't delete the account. Check your connection and try again.";
}

/**
 * Gap #12: destroy this identity EVERYWHERE — server rows first (rooms I
 * own, messages, memberships, reactions, push tokens, key, profile…), then
 * every local key it owned, then a fresh identity, like the erase flow.
 * Device preferences (theme/language/lock) survive. Returns ok:false with
 * a message when the server refuses; nothing is wiped locally in that case.
 */
export async function deleteAccount(): Promise<{ ok: boolean; error?: string }> {
  loadPrefs();
  const uid = prefs.userId || state.userId;
  const key = prefs.permanentKey;
  if (!uid || !key) return { ok: false, error: "No account found on this device." };
  try {
    // Best-effort: make sure our public-key row exists so the server can
    // verify the registration hash (a pre-existing row with a different
    // device key is fine — ownership is proven by the hash, not the jwk).
    try {
      await registerIdentityKey(uid, key);
    } catch {
      /* the RPC below verifies ownership anyway */
    }
    const regHash = await registrationHash(key);
    const { error } = await supabase.rpc("delete_my_account", {
      p_user_id: uid,
      p_reg_hash: regHash,
    });
    if (error) return { ok: false, error: friendlyDeleteError(error.message) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? friendlyDeleteError(err.message) : "Couldn't reach the server.",
    };
  }
  // Server side is gone — now this device: forgetIdentity's wipe runs the
  // dynamic sweep internally, leaving only device preferences behind, then
  // hydrate() installs a fresh identity.
  forgetIdentity();
  void hydrate();
  return { ok: true };
}

export async function getBackupPayload(): Promise<string> {
  loadPrefs();
  const key = prefs.permanentKey || "";
  // Contacts ride along so the people list survives restores.
  let contacts: { id: string; nickname: string; spaceCode?: string }[] | undefined;
  try {
    contacts = exportContacts();
  } catch {
    contacts = undefined;
  }
  // The device identity private key rides along too (same trust root as the
  // access key itself): restoring keeps the SAME verifiable identity. The
  // whole payload is AES-GCM encrypted — the token alone cannot be opened
  // without the permanent access key supplied separately at restore time.
  let idk: { kty: string; crv: string; x: string; y: string; d: string } | undefined;
  try {
    idk = exportIdentityJwk();
  } catch {
    idk = undefined;
  }
  return await createFullBackupPayload(key, prefs.displayName, prefs.codes, contacts, idk);
}

export async function restoreFromPermanentKey(
  input: string,
  backupToken?: string,
): Promise<{
  success: boolean;
  message: string;
  userId?: string;
}> {
  try {
    // Two-field restore: classify each field as "backup token" vs "access key"
    // so users can paste them in either field pair (legacy tokens are
    // self-contained and work in a single field).
    const primary = (input ?? "").trim();
    const secondary = (backupToken ?? "").trim();
    let token = "";
    let keyField = "";
    if (isBackupToken(primary)) token = primary;
    else if (primary) keyField = primary;
    if (secondary) {
      if (isBackupToken(secondary)) {
        if (!token) token = secondary;
      } else if (!keyField) {
        keyField = secondary;
      }
    }

    const parsed = token
      ? await parseBackupInput(token, keyField || undefined)
      : await parseBackupInput(keyField);
    if (parsed.error || !parsed.key) {
      return { success: false, message: parsed.error || "Invalid permanent access key" };
    }

    const validation = validatePermanentAccessKey(parsed.key);
    if (!validation.valid) {
      return { success: false, message: validation.error || "Invalid permanent access key" };
    }

    // Gap #12: a deleted identity stays dead. The server tombstone raises
    // from get_member_space_codes — surface that instead of restoring an
    // empty shell. Any other error (offline) keeps the old best-effort path.
    const { error: tombError } = await supabase.rpc("get_member_space_codes", {
      p_user_id: parsed.userId,
    });
    if (tombError && /deleted/i.test(tombError.message)) {
      return { success: false, message: "This account was deleted." };
    }

    prefs.permanentKey = validation.cleanKey;
    prefs.userId = parsed.userId;
    if (parsed.displayName) {
      prefs.displayName = parsed.displayName;
    }
    if (parsed.codes && parsed.codes.length > 0) {
      const mergedCodes = [...new Set([...prefs.codes, ...parsed.codes])];
      prefs.codes = mergedCodes;
    }
    if (parsed.contacts && parsed.contacts.length > 0) {
      try {
        mergeContacts(parsed.contacts);
      } catch {
        /* contacts restore is best-effort */
      }
    }
    if (parsed.idk) {
      try {
        importIdentityJwk(parsed.idk);
      } catch {
        /* a fresh keypair will be generated instead */
      }
    }
    ensureRegisteredIdentity();

    savePrefs();
    set({ userId: prefs.userId, displayName: prefs.displayName });

    // Pull explicit memberships first: this recovers silent + legacy spaces
    // that owner/author tracking cannot see.
    const memberCodes = await fetchMemberCodes(prefs.userId);
    if (memberCodes.length > 0) {
      prefs.codes = [...new Set([...prefs.codes, ...memberCodes.map((r) => r.code)])];
      savePrefs();
    }

    // Sync cloud spaces for this userId
    await syncUserSpacesFromCloud(prefs.userId);

    // Load space data and past messages
    await loadSpaces();

    const spaceCount = state.spaces.length;
    return {
      success: true,
      message: `Access granted! Restored ${spaceCount} space(s) & past chat history for ${prefs.userId}`,
      userId: prefs.userId,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Restoration failed";
    return { success: false, message: msg };
  }
}
