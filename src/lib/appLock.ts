// App lock with a duress passcode.
//
// Two passcodes gate this device at launch:
//   • the PRIMARY passcode restores your real identity and data;
//   • the DURESS passcode opens a decoy — everything `heymamaey.*` is sealed
//     into an AES-GCM vault and a fresh, empty identity takes its place, so
//     someone holding the device to your face sees a brand-new app.
// Recovery: your permanent access key (the same one that restores your
// identity on any device).
//
// How it fits together: setup generates a random 256-bit vault key and wraps
// it three times — under the primary passcode, the duress passcode and the
// access key (PBKDF2-SHA256, 150k iterations, per-wrap random salt). Only
// wrapped copies are stored; there is no plaintext key. Entering a passcode
// unwraps the vault key, which is also the proof that the passcode is right.
//
// Honest scope: this is a screen-level gate, the same posture as the reveal
// passcode. It stops someone at the keyboard — a casual thief, a coercer who
// is handed the device — but it is NOT disk encryption: an attacker with
// full access to this browser profile (devtools, copied files) can attack
// the stored material offline. It also pauses web/native push while locked
// so notifications can't preview real messages over the lock screen.
import {
  deriveUserIdFromAccessKey,
  generatePermanentAccessKey,
  validatePermanentAccessKey,
} from "@/lib/accessKey";

const CONFIG_KEY = "heymamaey.lock.v1";
const STATE_KEY = "heymamaey.lock.state";
const VAULT_KEY = "heymamaey.lock.vault";
const APP_PREFIX = "heymamaey.";
const LOCK_PREFIX = "heymamaey.lock.";
const PREFS_KEY = "heymamaey.prefs.v2";
const ITERATIONS = 150_000;
const enc = new TextEncoder();

type Wrap = { salt: string; iv: string; ct: string };
type LockConfig = { v: 1; w: Wrap; x: Wrap; r: Wrap };
type Vault = { v: 1; iv: string; ct: string };

export type UnlockOutcome = { ok: true } | { ok: false; error: string };

/* ---------- base64 ---------- */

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

/* ---------- crypto primitives ---------- */

/** PBKDF2-SHA256 of a secret under a per-wrap salt → AES-GCM-256 key. */
async function deriveWrapKey(
  secret: string,
  salt: Uint8Array,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: ITERATIONS,
      hash: "SHA-256",
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

async function aesKeyFromRaw(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    raw as unknown as BufferSource,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Wraps the vault key under a secret (passcode or access key). */
async function createWrap(secret: string, vaultKey: Uint8Array): Promise<Wrap> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveWrapKey(secret, salt, ["encrypt", "decrypt"]);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as unknown as BufferSource },
    key,
    vaultKey as unknown as BufferSource,
  );
  return { salt: toB64(salt), iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

/** Unwraps the vault key; null when the secret is wrong (or data corrupt). */
async function openWrap(secret: string, wrap: Wrap): Promise<Uint8Array | null> {
  try {
    const key = await deriveWrapKey(secret, fromB64(wrap.salt), ["encrypt", "decrypt"]);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(wrap.iv) as unknown as BufferSource },
      key,
      fromB64(wrap.ct) as unknown as BufferSource,
    );
    return new Uint8Array(pt);
  } catch {
    return null;
  }
}

/* ---------- vault (AES-GCM over the sealed localStorage entries) ---------- */

async function sealVault(entries: Record<string, string>, vaultKey: Uint8Array): Promise<Vault> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await aesKeyFromRaw(vaultKey);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as unknown as BufferSource },
    key,
    enc.encode(JSON.stringify(entries)) as unknown as BufferSource,
  );
  return { v: 1, iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

async function openVault(
  vault: Vault,
  vaultKey: Uint8Array,
): Promise<Record<string, string> | null> {
  try {
    const key = await aesKeyFromRaw(vaultKey);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(vault.iv) as unknown as BufferSource },
      key,
      fromB64(vault.ct) as unknown as BufferSource,
    );
    const parsed: unknown = JSON.parse(new TextDecoder().decode(pt));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return null;
  }
}

/* ---------- localStorage sweep ---------- */

function listAppKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(APP_PREFIX) && !k.startsWith(LOCK_PREFIX)) keys.push(k);
    }
  } catch {
    /* nothing readable */
  }
  return keys;
}

/** Snapshot of everything this app stores locally (lock state excluded). */
function appEntries(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (const k of listAppKeys()) {
      const v = localStorage.getItem(k);
      if (v !== null) out[k] = v;
    }
  } catch {
    /* nothing readable */
  }
  return out;
}

/** Removes every app key except the lock's own state (keeps the vault safe). */
function wipeAppKeys(): void {
  try {
    for (const k of listAppKeys()) localStorage.removeItem(k);
  } catch {
    /* nothing to wipe */
  }
}

/** Replaces the app's local data wholesale with `entries`. */
function writeEntries(entries: Record<string, string>): void {
  wipeAppKeys();
  try {
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  } catch {
    /* quota — best effort */
  }
}

/**
 * A brand-new decoy identity: fresh permanent key → fresh userId, empty
 * space list, default name. Same generation path as a first launch, so the
 * decoy is indistinguishable from a real new install.
 */
function writeDecoyIdentity(): void {
  try {
    const permanentKey = generatePermanentAccessKey();
    const userId = deriveUserIdFromAccessKey(permanentKey);
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ userId, displayName: "You", codes: [], permanentKey }),
    );
  } catch {
    /* secure randomness missing — loadPrefs() will generate on hydrate */
  }
}

/* ---------- config I/O ---------- */

function readConfig(): LockConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockConfig>;
    if (parsed.w && parsed.x && parsed.r) return parsed as LockConfig;
    return null;
  } catch {
    return null;
  }
}

function readVault(): Vault | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Vault>;
    if (parsed.iv && parsed.ct) return parsed as Vault;
    return null;
  } catch {
    return null;
  }
}

/* ---------- wrong-attempt backoff (same curve as the reveal passcode) ---------- */

let failStreak = 0;
let lastFailAt = 0;

async function backoff(): Promise<void> {
  if (failStreak > 0) {
    const wait = Math.min(1000 * 2 ** (failStreak - 1), 8000);
    const since = Date.now() - lastFailAt;
    if (since < wait) await new Promise((r) => setTimeout(r, wait - since));
  }
}

function recordFail(): void {
  failStreak += 1;
  lastFailAt = Date.now();
}

function recordSuccess(): void {
  failStreak = 0;
}

/* ---------- public API ---------- */

/** True when this device has an app lock configured. */
export function needsAppLock(): boolean {
  try {
    return Boolean(localStorage.getItem(CONFIG_KEY));
  } catch {
    return false;
  }
}

/** True while the real data is vaulted and a decoy identity is in place. */
export function isLockSealed(): boolean {
  try {
    return localStorage.getItem(STATE_KEY) === "decoy";
  } catch {
    return false;
  }
}

/** Passcode rules: same 4–64 range as the reveal passcode. */
export function validateLockPasscode(passcode: string): string | null {
  const len = passcode.trim().length;
  if (len < 4) return "Passcode must be at least 4 characters.";
  if (len > 64) return "Passcode must be 64 characters or fewer.";
  return null;
}

/**
 * Side-effect-free passcode check (used by Chat Lock): verifies the PRIMARY
 * wrap only — a duress credential must never open real chats — and never
 * restores, seals or rewrites anything, unlike unlockApp(). A missing or
 * corrupt config passes, mirroring unlockApp()'s "nothing to check" path.
 */
export async function verifyAppPasscode(passcode: string): Promise<boolean> {
  const config = readConfig();
  if (!config) return true;
  const raw = await openWrap(passcode, config.w);
  return raw !== null;
}

/**
 * Creates (or replaces) the app lock: wraps the vault key under the primary
 * passcode, the duress passcode and the permanent access key, and seals a
 * first snapshot of the current data so every later seal/restore has ground
 * truth to work from.
 */
export async function setupAppLock(input: {
  primary: string;
  duress: string;
  accessKey: string;
}): Promise<void> {
  if (isLockSealed()) throw new Error("Unlock with your primary passcode first.");
  const primaryProblem = validateLockPasscode(input.primary);
  if (primaryProblem) throw new Error(primaryProblem);
  const duressProblem = validateLockPasscode(input.duress);
  if (duressProblem) throw new Error(duressProblem);
  if (input.primary === input.duress) {
    throw new Error("The two passcodes must be different.");
  }
  const keyValidation = validatePermanentAccessKey(input.accessKey);
  if (!keyValidation.valid) {
    throw new Error("Your permanent access key is missing — regenerate your identity first.");
  }

  const vaultKey = crypto.getRandomValues(new Uint8Array(32));
  const [w, x, r] = await Promise.all([
    createWrap(input.primary, vaultKey),
    createWrap(input.duress, vaultKey),
    createWrap(keyValidation.cleanKey, vaultKey),
  ]);
  const vault = await sealVault(appEntries(), vaultKey);

  localStorage.setItem(CONFIG_KEY, JSON.stringify({ v: 1, w, x, r } satisfies LockConfig));
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
  localStorage.setItem(STATE_KEY, "live");
}

/**
 * The lock screen's single entry point: tries the primary passcode first,
 * then the duress one. Primary restores (or refreshes) the real data; the
 * duress passcode seals the real data and swaps in the decoy identity.
 */
export async function unlockApp(passcode: string): Promise<UnlockOutcome> {
  const config = readConfig();
  if (!config) return { ok: true };
  await backoff();

  const primaryRaw = await openWrap(passcode, config.w);
  if (primaryRaw) {
    const outcome = await primaryUnlock(primaryRaw);
    recordSuccess();
    return outcome;
  }

  const duressRaw = await openWrap(passcode, config.x);
  if (duressRaw) {
    const outcome = await duressUnlock(duressRaw);
    recordSuccess();
    return outcome;
  }

  recordFail();
  return { ok: false, error: "Incorrect passcode." };
}

async function primaryUnlock(vaultKey: Uint8Array): Promise<UnlockOutcome> {
  if (isLockSealed()) {
    // Coming back from decoy mode: the vault is the truth — restore it.
    const vault = readVault();
    const entries = vault ? await openVault(vault, vaultKey) : null;
    if (!entries) {
      return {
        ok: false,
        error: "Your saved data can't be opened — recover with your permanent access key.",
      };
    }
    writeEntries(entries);
    localStorage.setItem(STATE_KEY, "live");
    return { ok: true };
  }
  // Data is already live (a normal unlock): refresh the vault snapshot so a
  // duress seal later never restores stale data.
  const vault = await sealVault(appEntries(), vaultKey);
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
  return { ok: true };
}

async function duressUnlock(vaultKey: Uint8Array): Promise<UnlockOutcome> {
  if (isLockSealed()) {
    // Already in decoy mode — the decoy is in place, nothing to seal.
    return { ok: true };
  }
  // First duress entry: seal the real data NOW (fresh — everything this
  // device currently holds), then replace it with a brand-new decoy. The
  // four writes below are one synchronous block, so there is no crash
  // window between "sealed" and "wiped".
  const vault = await sealVault(appEntries(), vaultKey);
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
  localStorage.setItem(STATE_KEY, "decoy");
  wipeAppKeys();
  writeDecoyIdentity();
  return { ok: true };
}

/**
 * Forgot-passcode recovery: the permanent access key unwraps the same vault
 * key. Restores real data if a decoy is in place, then removes the lock so
 * a new passcode can be chosen in Settings.
 */
export async function recoverWithAccessKey(input: string): Promise<UnlockOutcome> {
  const config = readConfig();
  if (!config) return { ok: true };
  await backoff();

  const validation = validatePermanentAccessKey(input);
  if (!validation.valid) {
    recordFail();
    return { ok: false, error: "Enter your permanent access key (XXXXX-XXXXX-XXXXX-XXXXX)." };
  }
  const vaultKey = await openWrap(validation.cleanKey, config.r);
  if (!vaultKey) {
    recordFail();
    return { ok: false, error: "That access key doesn't match this device." };
  }

  if (isLockSealed()) {
    const vault = readVault();
    const entries = vault ? await openVault(vault, vaultKey) : null;
    if (entries) writeEntries(entries);
  }
  try {
    localStorage.removeItem(CONFIG_KEY);
    localStorage.removeItem(STATE_KEY);
    localStorage.removeItem(VAULT_KEY);
  } catch {
    /* nothing to clear */
  }
  recordSuccess();
  return { ok: true };
}

/** Settings → Change passcode: verify the current one, re-wrap under a new. */
export async function changeLockPasscode(current: string, next: string): Promise<UnlockOutcome> {
  const config = readConfig();
  if (!config) return { ok: false, error: "App lock isn't set up on this device." };
  const problem = validateLockPasscode(next);
  if (problem) return { ok: false, error: problem };
  await backoff();

  const vaultKey = await openWrap(current, config.w);
  if (!vaultKey) {
    recordFail();
    return { ok: false, error: "Incorrect current passcode." };
  }
  // The new primary must not be the duress passcode — one code doing both
  // jobs would defeat the decoy. Proven without storing any plaintext.
  const duressClash = await openWrap(next, config.x);
  if (duressClash) {
    recordSuccess();
    return { ok: false, error: "That's your duress passcode — choose a different one." };
  }

  const w = await createWrap(next, vaultKey);
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...config, w } satisfies LockConfig));
  recordSuccess();
  return { ok: true };
}

/**
 * Settings → Remove lock. Refuses while a decoy is in place: the wraps in
 * the config are the ONLY path back to the vaulted real data.
 */
export function removeAppLock(): boolean {
  if (isLockSealed()) return false;
  try {
    localStorage.removeItem(CONFIG_KEY);
    localStorage.removeItem(STATE_KEY);
    localStorage.removeItem(VAULT_KEY);
  } catch {
    /* nothing to clear */
  }
  failStreak = 0;
  return true;
}
