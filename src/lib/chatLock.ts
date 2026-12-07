// Chat Lock: hide individual conversations behind a passcode — WhatsApp's
// "Chat Lock", which Discord has nothing equivalent to. It layers UNDER the
// whole-app lock: the app gate protects the launch, this protects one
// conversation while the app is already open (shoulder-surfing, a shared
// screen, the device handed over mid-session).
//
// Where things live:
//   • one localStorage record under the `heymamaey.` prefix, so the
//     app-lock vault sweeps it into the duress seal automatically
//     (appLock only excludes `heymamaey.lock.*`) — a duress unlock hides
//     which chats are locked along with everything else;
//   • authentication is MEMORY ONLY: every reload starts locked again, so
//     refreshing the page can never bypass it.
//
// Credential: the app passcode when one is configured (verified
// side-effect-free — never through unlockApp(), which restores/seals the
// vault), otherwise a dedicated Chat Lock PIN created on first lock.

import { useSyncExternalStore } from "react";
import { needsAppLock, validateLockPasscode, verifyAppPasscode } from "./appLock";

const KEY = "heymamaey.chatlock.v1";
const ITERATIONS = 150_000;

type PinRecord = { salt: string; hash: string };
type ChatLockRecord = { v: 1; codes: string[]; pin: PinRecord | null };

/**
 * Locked space CODES (ids churn across re-joins, codes don't) plus which of
 * them were authenticated this session.
 */
export type ChatLockSnapshot = { lockedCodes: string[]; revealedCodes: string[] };

const EMPTY: ChatLockSnapshot = { lockedCodes: [], revealedCodes: [] };

/* ---------- base64 ---------- */

const enc = new TextEncoder();

function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromB64(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Length-safe equality (no early exit on the first differing byte). */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------- storage ---------- */

function load(): ChatLockRecord {
  if (typeof window === "undefined") return { v: 1, codes: [], pin: null };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { v: 1, codes: [], pin: null };
    const parsed = JSON.parse(raw) as Partial<ChatLockRecord>;
    const codes = Array.isArray(parsed.codes)
      ? parsed.codes.filter((c): c is string => typeof c === "string")
      : [];
    const pin =
      parsed.pin && typeof parsed.pin.salt === "string" && typeof parsed.pin.hash === "string"
        ? { salt: parsed.pin.salt, hash: parsed.pin.hash }
        : null;
    return { v: 1, codes, pin };
  } catch {
    return { v: 1, codes: [], pin: null };
  }
}

let record = load();
/**
 * Re-read before every read that gates access and before every write:
 * another tab (or an app-lock vault restore) may have changed the record
 * since this module loaded — a stale write would silently drop locks.
 */
function refresh() {
  record = load();
}
/** Session-only: cleared on every reload, by design. */
const revealed = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: ChatLockSnapshot | null = null;

function current(): ChatLockSnapshot {
  if (!snapshot) snapshot = { lockedCodes: [...record.codes], revealedCodes: [...revealed] };
  return snapshot;
}

function emit() {
  snapshot = null;
  listeners.forEach((l) => l());
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    /* quota/denied — the lock holds until the next successful write */
  }
}

const store = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: current,
};

export function useChatLock(): ChatLockSnapshot {
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY);
}

// Another tab locking/unlocking a chat re-reads and re-renders this one.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    refresh();
    emit();
  });
}

/* ---------- derived ---------- */

/** True when this chat is locked AND not authenticated this session. */
export function isHiddenByLock(snap: ChatLockSnapshot, code: string): boolean {
  return snap.lockedCodes.includes(code) && !snap.revealedCodes.includes(code);
}

/** Locked chats still waiting for a passcode this session. */
export function pendingLocks(snap: ChatLockSnapshot): string[] {
  const done = new Set(snap.revealedCodes);
  return snap.lockedCodes.filter((c) => !done.has(c));
}

/** Whether a credential exists to lock with (app passcode or Chat Lock PIN). */
export function hasChatLockCredential(): boolean {
  refresh();
  return needsAppLock() || record.pin !== null;
}

/* ---------- mutations ---------- */

/** Turn Chat Lock on for a chat. The caller must have checked the credential. */
export function lockChat(code: string): void {
  refresh();
  const wasRevealed = revealed.delete(code);
  if (record.codes.includes(code)) {
    if (wasRevealed) emit();
    return;
  }
  record.codes = [...record.codes, code];
  persist();
  emit();
}

/** Re-hide a locked chat that is currently open (session re-lock). */
export function relockChat(code: string): void {
  if (revealed.delete(code)) emit();
}

/** Turn Chat Lock off for a chat entirely. */
export function removeChatLock(code: string): void {
  refresh();
  const had = record.codes.includes(code);
  const wasRevealed = revealed.delete(code);
  if (!had && !wasRevealed) return;
  record.codes = record.codes.filter((c) => c !== code);
  persist();
  emit();
}

/* ---------- PIN ---------- */

async function hashPin(pin: string, salt: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: ITERATIONS,
      hash: "SHA-256",
    },
    base,
    256,
  );
  return toB64(new Uint8Array(bits));
}

/** Creates (or replaces) the Chat Lock PIN used when no app passcode exists. */
export async function setChatLockPin(pin: string): Promise<string | null> {
  const problem = validateLockPasscode(pin);
  if (problem) return problem;
  refresh();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPin(pin, salt);
  record.pin = { salt: toB64(salt), hash };
  persist();
  return null;
}

/* ---------- verification ---------- */

// Wrong-attempt backoff, same curve as the app lock and reveal passcode.
let failStreak = 0;
let lastFailAt = 0;

async function backoff(): Promise<void> {
  if (failStreak > 0) {
    const wait = Math.min(1000 * 2 ** (failStreak - 1), 8000);
    const since = Date.now() - lastFailAt;
    if (since < wait) await new Promise((r) => setTimeout(r, wait - since));
  }
}

/**
 * Verifies a passcode WITHOUT touching app state: the app's PRIMARY wrap
 * first (never the duress one — a duress credential must not open real
 * chats), then the Chat Lock PIN. Returns an error message, or null.
 */
export async function verifyChatCredential(passcode: string): Promise<string | null> {
  const problem = validateLockPasscode(passcode);
  if (problem) return problem;
  refresh();
  await backoff();

  if (needsAppLock() && (await verifyAppPasscode(passcode))) {
    failStreak = 0;
    return null;
  }
  if (record.pin) {
    const hash = await hashPin(passcode, fromB64(record.pin.salt));
    if (same(hash, record.pin.hash)) {
      failStreak = 0;
      return null;
    }
  }
  if (!needsAppLock() && !record.pin) return "Chat Lock isn't set up on this device.";

  failStreak += 1;
  lastFailAt = Date.now();
  return "Incorrect passcode.";
}

/** Authenticate, then open these locked chats for the rest of this session. */
export async function revealLockedChats(codes: string[], passcode: string): Promise<string | null> {
  if (codes.length === 0) return null;
  const error = await verifyChatCredential(passcode);
  if (error) return error;
  let changed = false;
  for (const code of codes) {
    if (!revealed.has(code)) {
      revealed.add(code);
      changed = true;
    }
  }
  if (changed) emit();
  return null;
}
