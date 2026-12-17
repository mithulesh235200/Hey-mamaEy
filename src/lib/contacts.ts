// Friends list: semi-permanent Unique Identity Codes (like phone numbers).
// A contact is a friend's user ID + nickname + the linked 1:1 space code.
// Stored locally per device and included in the access-key backup payload,
// so contacts survive restores. No server directory: invites travel via push.

import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { removeContactPhoto } from "./contactPhotos";
import type { Space } from "./heymama";

export type Contact = {
  /** Friend's identity code, normalized uppercase (e.g. MAMA-1234-EYAB). */
  id: string;
  nickname: string;
  /** Linked 1:1 space code (empty until the first chat/invite). */
  spaceCode?: string;
  addedAt: number;
  /** Pinned identity-key fingerprint (trust-on-first-use, Phase 2). */
  keyprint?: string;
  /** True when a verified message arrived under a DIFFERENT pinned key. */
  keyChanged?: boolean;
};

const CONTACTS_KEY = "heymamaey.contacts.v1";
const MAX_CONTACTS = 200;

/** Trim + uppercase. Returns "" when the shape is unusable. */
export function normalizeContactId(input: string): string {
  const clean = (input ?? "").trim().toUpperCase();
  if (clean.length < 3 || clean.length > 64) return "";
  if (!/^[A-Z0-9][A-Z0-9-]*[A-Z0-9]$/.test(clean)) return "";
  return clean;
}

export function isValidContactId(input: string): boolean {
  return normalizeContactId(input) !== "";
}

/**
 * QR payload for "add me" (QR quick-add). A distinct prefix from the
 * device-link QR (HME-LINK1:) so a scanner aimed at the wrong code is
 * simply ignored instead of misread.
 */
const FRIEND_QR_PREFIX = "HME-ADD1:";

export function friendQrPayload(userId: string): string {
  return `${FRIEND_QR_PREFIX}${(userId ?? "").trim()}`;
}

/** Extract the identity code from a scanned add-friend QR, else null. */
export function parseFriendQr(raw: string): string | null {
  if (!raw.startsWith(FRIEND_QR_PREFIX)) return null;
  const id = normalizeContactId(raw.slice(FRIEND_QR_PREFIX.length));
  return id || null;
}

function loadContacts(): Contact[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CONTACTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: Contact[] = [];
    for (const entry of parsed) {
      const c = entry as Partial<Contact>;
      const id = normalizeContactId(String(c.id ?? ""));
      const nickname = String(c.nickname ?? "")
        .trim()
        .slice(0, 40);
      if (!id || !nickname) continue;
      const spaceCode =
        typeof c.spaceCode === "string" && c.spaceCode.trim() ? c.spaceCode.trim() : undefined;
      const keyprint =
        typeof c.keyprint === "string" && /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/.test(c.keyprint)
          ? c.keyprint
          : undefined;
      out.push({
        id,
        nickname,
        ...(spaceCode !== undefined && { spaceCode }),
        addedAt: typeof c.addedAt === "number" ? c.addedAt : Date.now(),
        ...(keyprint !== undefined && { keyprint }),
        ...(c.keyChanged === true && { keyChanged: true as const }),
      });
      if (out.length >= MAX_CONTACTS) break;
    }
    // De-dupe by id, keep first.
    return [...new Map(out.map((c) => [c.id, c])).values()];
  } catch {
    return [];
  }
}

function saveContacts(next: Contact[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONTACTS_KEY, JSON.stringify(next.slice(0, MAX_CONTACTS)));
  } catch {
    /* storage denied — contacts stay in memory */
  }
}

let contacts: Contact[] = typeof window === "undefined" ? [] : loadContacts();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function set(next: Contact[]) {
  contacts = next;
  saveContacts(next);
  emit();
}

export const contactStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => contacts,
};

export function useContacts(): Contact[] {
  return useSyncExternalStore(contactStore.subscribe, contactStore.get, () => []);
}

/** Portable snapshot for the access-key backup payload. */
export function exportContacts(): {
  id: string;
  nickname: string;
  spaceCode?: string;
  keyprint?: string;
}[] {
  return contacts.map((c) => ({
    id: c.id,
    nickname: c.nickname,
    ...(c.spaceCode !== undefined && { spaceCode: c.spaceCode }),
    ...(c.keyprint !== undefined && { keyprint: c.keyprint }),
  }));
}

/** Merge backup contacts in: add missing, fill gaps, never clobber local edits. */
export function mergeContacts(
  incoming: { id?: unknown; nickname?: unknown; spaceCode?: unknown; keyprint?: unknown }[],
): number {
  if (!Array.isArray(incoming) || incoming.length === 0) return 0;
  const byId = new Map(contacts.map((c) => [c.id, c]));
  let added = 0;
  for (const raw of incoming.slice(0, MAX_CONTACTS)) {
    if (!raw || typeof raw !== "object") continue;
    const id = normalizeContactId(String((raw as { id?: unknown }).id ?? ""));
    if (!id) continue;
    const nickname = String((raw as { nickname?: unknown }).nickname ?? "")
      .trim()
      .slice(0, 40);
    const spaceCode =
      typeof (raw as { spaceCode?: unknown }).spaceCode === "string" &&
      ((raw as { spaceCode?: string }).spaceCode ?? "").trim()
        ? ((raw as { spaceCode?: string }).spaceCode ?? "").trim()
        : undefined;
    const keyprint =
      typeof (raw as { keyprint?: unknown }).keyprint === "string" &&
      /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/.test((raw as { keyprint?: string }).keyprint ?? "")
        ? ((raw as { keyprint?: string }).keyprint as string)
        : undefined;
    const existing = byId.get(id);
    if (!existing) {
      if (!nickname) continue;
      byId.set(id, {
        id,
        nickname,
        ...(spaceCode !== undefined && { spaceCode }),
        ...(keyprint !== undefined && { keyprint }),
        addedAt: Date.now(),
      });
      added++;
    } else {
      let updated = existing;
      if (spaceCode && !existing.spaceCode) updated = { ...updated, spaceCode };
      if (keyprint && !existing.keyprint) updated = { ...updated, keyprint };
      byId.set(id, updated);
    }
  }
  set([...byId.values()]);
  return added;
}

/**
 * My consent: "this identity may open a 1:1 thread with me" (server-side
 * dm_approvals). Fire-and-forget on save — if the upload fails the request
 * queue still works: their first tap queues a request my side auto-accepts
 * because they're in my contacts.
 */
function recordApproval(otherId: string, ownId?: string): void {
  const me = (ownId ?? "").trim();
  if (!me || !otherId) return;
  supabase.rpc("record_dm_approval", { p_me: me, p_other: otherId }).then(
    () => undefined,
    () => undefined,
  );
}

export function addContact(
  rawId: string,
  nickname: string,
  ownId?: string,
): { ok: boolean; error?: string } {
  const id = normalizeContactId(rawId);
  if (!id) return { ok: false, error: "Enter a valid identity code (e.g. MAMA-1234-EYAB)." };
  const name = (nickname ?? "").trim().slice(0, 40);
  if (!name) return { ok: false, error: "Give this friend a nickname." };
  if (ownId && id === ownId.trim().toUpperCase()) {
    return { ok: false, error: "That's your own code — share it with a friend instead." };
  }
  if (contacts.some((c) => c.id === id)) return { ok: false, error: "Already in your people." };
  if (contacts.length >= MAX_CONTACTS) return { ok: false, error: "People list is full." };
  set([...contacts, { id, nickname: name, addedAt: Date.now() }]);
  recordApproval(id, ownId);
  return { ok: true };
}

export function removeContact(id: string): boolean {
  const key = normalizeContactId(id);
  if (!key || !contacts.some((c) => c.id === key)) return false;
  // Their photo lives only in OUR view — drop it with them.
  removeContactPhoto(key);
  set(contacts.filter((c) => c.id !== key));
  return true;
}

/**
 * Rename a friend — only YOUR local label changes (the other side never
 * sees it). Returns false when nothing changed.
 */
export function renameContact(id: string, nickname: string): boolean {
  const key = normalizeContactId(id);
  const name = (nickname ?? "").trim().slice(0, 40);
  if (!key || !name) return false;
  const index = contacts.findIndex((c) => c.id === key);
  const existing = contacts[index];
  if (!existing || existing.nickname === name) return false;
  const next = [...contacts];
  next[index] = { ...existing, nickname: name };
  set(next);
  return true;
}

export function linkContactSpace(id: string, spaceCode: string): void {
  const key = normalizeContactId(id);
  const code = (spaceCode ?? "").trim();
  if (!key || !code) return;
  set(contacts.map((c) => (c.id === key ? { ...c, spaceCode: code } : c)));
}

export function getContact(id: string): Contact | null {
  const key = normalizeContactId(id);
  return contacts.find((c) => c.id === key) ?? null;
}

/**
 * Trust-on-first-use pinning (Phase 2). Records the fingerprint from the
 * first VERIFIED message; later mismatches flag the contact instead of
 * silently switching trust. Returns "pinned" | "ok" | "changed" | "unknown".
 */
export function pinContactKey(id: string, print: string): "pinned" | "ok" | "changed" | "unknown" {
  const key = normalizeContactId(id);
  const contact = contacts.find((c) => c.id === key);
  if (!contact || !print) return "unknown";
  if (!contact.keyprint) {
    set(contacts.map((c) => (c.id === key ? { ...c, keyprint: print } : c)));
    return "pinned";
  }
  if (contact.keyprint === print) {
    if (contact.keyChanged) {
      set(contacts.map((c) => (c.id === key ? { ...c, keyChanged: false } : c)));
    }
    return "ok";
  }
  set(contacts.map((c) => (c.id === key ? { ...c, keyChanged: true } : c)));
  return "changed";
}

/** Drop the whole people list (fresh identity). */
export function clearContacts(): void {
  set([]);
}

/**
 * WhatsApp-style chat title: OUR saved nickname for the friend when this
 * is their direct chat (each side shows its own name for the other — the
 * room's stored name is only the creator's perspective), else the room
 * name with the legacy "Chat with " prefix stripped so rooms created
 * before the rename still display as a bare name.
 */
export function chatTitleFor(space: { code: string; name: string }, contacts: Contact[]): string {
  const linked = contacts.find((c) => c.spaceCode === space.code);
  if (linked?.nickname) return linked.nickname;
  if (space.name.startsWith("Chat with ")) {
    const bare = space.name.slice("Chat with ".length).trim();
    if (bare) return bare;
  }
  return space.name;
}

/**
 * Open the 1:1 chat for a friend. WhatsApp-like pairing: the server keeps
 * ONE direct thread per identity pair, so whichever side opens the chat
 * first creates THE shared room and both sides always land on the same
 * code (the friend is pre-registered as a member and discovers the room
 * through the membership sync — no push invite needed).
 *
 * Stranger gate: when the other identity hasn't consented to us yet, the
 * server queues a REQUEST instead and this resolves
 * {status:'requested'} — the caller should say so (and may push-notify
 * them); nothing exists on their side until they accept in People.
 * The legacy per-contact link remains as the offline / pre-migration
 * fallback. Never throws (returns null on failure).
 */
export type OpenDirectResult =
  { status: "open"; space: Space } | { status: "requested"; target: string; name: string };

export async function openDirectChat(contactId: string): Promise<OpenDirectResult | null> {
  const contact = getContact(contactId);
  if (!contact) return null;
  const hm = await import("./heymama");
  try {
    const direct = await hm.getOrCreateDirectSpace(contact.id, contact.nickname);
    if (direct) {
      if (direct.status === "requested") {
        return { status: "requested", target: contact.id, name: contact.nickname };
      }
      if (contact.spaceCode !== direct.space.code) linkContactSpace(contact.id, direct.space.code);
      return direct;
    }
  } catch {
    /* offline / RPC unavailable — legacy flow below */
  }
  const current = hm.store.get();
  if (contact.spaceCode) {
    const local = current.spaces.find((s) => s.code === contact.spaceCode);
    if (local) {
      hm.setActiveSpace(local.id);
      hm.markSpaceAsRead(local.id);
      return { status: "open", space: local };
    }
    try {
      const joined = await hm.joinSpace(contact.spaceCode);
      if (joined) return { status: "open", space: joined };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("SPACE_JOIN_PENDING")) {
        // Host gates this room: ask instead of silently creating a new one
        // (which would relink the contact to the wrong space).
        const { requestApproval } = await import("./joinApproval");
        const { t } = await import("./i18n");
        const outcome = await requestApproval(contact.spaceCode, contact.nickname);
        if (outcome === "approved") {
          const retry = await hm.joinSpace(contact.spaceCode).catch(() => null);
          if (retry) return { status: "open", space: retry };
        } else if (outcome === "pending") {
          const { toast } = await import("sonner");
          toast.info(t("ap.sent"), { description: contact.nickname });
        }
        return null;
      }
      /* linked code dead (locked/banned/deleted) — create a fresh one below */
    }
  }
  try {
    const created = await hm.createSpace(contact.nickname, { mode: "private" });
    if (created) linkContactSpace(contact.id, created.code);
    return created ? { status: "open", space: created } : null;
  } catch {
    return null;
  }
}

export type InviteResult = { sent: number };

/**
 * Deliver a chat invite to a friend's devices via push (server fan-out by
 * user ID). Resolves {sent: n}; n === 0 means the friend has no reachable
 * push device — share the space code manually instead. Throws on bad input
 * or network failure.
 */
export async function sendFriendInvite(opts: {
  targetUserId: string;
  spaceCode: string;
  spaceName: string;
}): Promise<InviteResult> {
  const target = normalizeContactId(opts.targetUserId);
  if (!target) throw new Error("Invalid identity code.");
  const code = (opts.spaceCode ?? "").trim();
  if (!code) throw new Error("No space to invite to yet — chat first.");
  const hm = await import("./heymama");
  const me = hm.store.get();
  if (!me.userId) throw new Error("Identity not ready yet.");
  const { data, error } = await supabase.functions.invoke("invite-friend", {
    body: {
      target_user_id: target,
      from_user_id: me.userId,
      from_name: (me.displayName || "A friend").slice(0, 40),
      space_code: code,
      space_name: (opts.spaceName || "a private chat").slice(0, 60),
    },
  });
  if (error) {
    const msg = error.message || "Invite failed to send.";
    // FunctionsFetchError = network-level failure (Edge Function not deployed
    // to Supabase, wrong project URL, or CORS). FunctionsHttpError = the
    // function ran but returned an error (missing secrets, bad input, etc.).
    const typedErr = new Error(msg);
    (typedErr as { kind?: string }).kind =
      error.name === "FunctionsFetchError" ? "network" : "function";
    throw typedErr;
  }
  const sent = Number((data as { sent?: unknown } | null)?.sent ?? 0);
  return { sent: Number.isFinite(sent) ? sent : 0 };
}

/**
 * Push "X wants to chat" to a stranger's devices after our DM tap was
 * queued as a request (see openDirectChat). Resolves {sent: n}; n === 0
 * means no reachable push device — they'll still see the request in
 * People → Requests on their next poll. Throws on bad input / network.
 */
export async function sendDmRequestPush(targetUserId: string): Promise<InviteResult> {
  const target = normalizeContactId(targetUserId);
  if (!target) throw new Error("Invalid identity code.");
  const hm = await import("./heymama");
  const me = hm.store.get();
  if (!me.userId) throw new Error("Identity not ready yet.");
  const { data, error } = await supabase.functions.invoke("dm-request", {
    body: {
      target_user_id: target,
      from_user_id: me.userId,
      from_name: (me.displayName || "A friend").slice(0, 40),
    },
  });
  if (error) {
    const typedErr = new Error(error.message || "Request notification failed.");
    (typedErr as { kind?: string }).kind =
      error.name === "FunctionsFetchError" ? "network" : "function";
    throw typedErr;
  }
  const sent = Number((data as { sent?: unknown } | null)?.sent ?? 0);
  return { sent: Number.isFinite(sent) ? sent : 0 };
}
