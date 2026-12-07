// QR device link — WhatsApp-Web-style "scan to open your chats here".
//
// Direction is fixed: the device WITHOUT an identity SHOWS the QR, the
// device WITH the identity SCANS it and ships its backup over. The manual
// permanent-key entry stays untouched — this is a second door, not a
// replacement.
//
// Crypto (WebCrypto only, no dependencies): the display side generates an
// ephemeral ECDH P-256 keypair in memory. The QR carries PUBLIC material
// only — a random link id plus the public key — so photographing the code
// yields nothing. The scanner encrypts {access key, backup token} to that
// key with ECDH → HKDF-SHA256 → AES-256-GCM; the private half never leaves
// the displaying browser, so neither Supabase nor anyone reading the
// device_links row can ever decrypt the payload. The row itself is pure
// rendezvous: 2-minute TTL, first writer wins, owner-secret-gated reads.

import { supabase } from "@/integrations/supabase/client";
import { getBackupPayload, getPermanentKey } from "./heymama";

const QR_PREFIX = "HME-LINK1:";
const LINK_TTL_MS = 120_000;
const POLL_INTERVAL_MS = 1500;
const enc = new TextEncoder();
const HKDF_INFO = enc.encode("heymamaey-device-link-v1");

/* ---------- base64url ---------- */

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(value: string): Uint8Array {
  const b = value.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomB64url(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return b64url(buf);
}

/* ---------- ECDH → HKDF → AES-GCM ---------- */

type EcPub = { x: string; y: string };

async function generateKeyPair(): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
}

async function exportPub(pair: CryptoKeyPair): Promise<EcPub> {
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as { x?: string; y?: string };
  return { x: jwk.x ?? "", y: jwk.y ?? "" };
}

async function importPeerPub(pub: EcPub): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: pub.x, y: pub.y },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
}

/** Shared secret: ECDH(my private, their public) → HKDF(salt = link id). */
async function deriveAesKey(myPriv: CryptoKey, peerPub: EcPub, linkId: string): Promise<CryptoKey> {
  const pub = await importPeerPub(peerPub);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, myPriv, 256);
  const base = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode(linkId), info: HKDF_INFO },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/* ---------- QR format ---------- */

export type LinkTarget = { linkId: string; pub: EcPub };

/**
 * Parses `HME-LINK1:<linkId>:<x>:<y>`. Strict: everything here is public
 * material, but an malformed code must die before it reaches the network.
 */
export function parseLinkQr(text: string): LinkTarget | null {
  const raw = (text ?? "").trim();
  if (!raw.startsWith(QR_PREFIX)) return null;
  const parts = raw.slice(QR_PREFIX.length).split(":");
  if (parts.length !== 3) return null;
  const [linkId, x, y] = parts;
  if (!linkId || !x || !y) return null;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(linkId)) return null;
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(x) || !/^[A-Za-z0-9_-]{40,64}$/.test(y)) return null;
  return { linkId, pub: { x, y } };
}

/** Builds the QR content for a freshly created link. */
function buildLinkQr(linkId: string, pub: EcPub): string {
  return `${QR_PREFIX}${linkId}:${pub.x}:${pub.y}`;
}

/* ---------- display side (device without identity) ---------- */

export type LinkedIdentity = { key: string; token: string };

export class DeviceLinkError extends Error {
  readonly reason: "expired" | "canceled" | "failed";
  constructor(reason: "expired" | "canceled" | "failed") {
    super(reason);
    this.reason = reason;
    this.name = "DeviceLinkError";
  }
}

export type DeviceLinkSession = {
  /** QR content — public material only. */
  qr: string;
  /** Resolves when the scanner delivers a payload this device can decrypt. */
  wait: Promise<LinkedIdentity>;
  /** Abort (modal closed / new code). Rejects `wait` with reason "canceled". */
  cancel: () => void;
};

async function decryptLinkPayload(
  raw: string,
  myPriv: CryptoKey,
  linkId: string,
): Promise<LinkedIdentity | null> {
  try {
    const msg = JSON.parse(raw) as { v?: number; pub?: EcPub; iv?: string; ct?: string };
    if (msg.v !== 1 || !msg.pub || !msg.iv || !msg.ct) return null;
    const key = await deriveAesKey(myPriv, msg.pub, linkId);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64url(msg.iv) as unknown as BufferSource },
      key,
      fromB64url(msg.ct) as unknown as BufferSource,
    );
    const body = JSON.parse(new TextDecoder().decode(pt)) as {
      v?: number;
      k?: string;
      t?: string;
    };
    if (body.v !== 1 || !body.k || !body.t) return null;
    return { key: body.k, token: body.t };
  } catch {
    return null; // forged or corrupted — never surface partial state
  }
}

/**
 * Opens a link session: creates the rendezvous row, returns the QR content
 * and a promise that resolves with the scanner's identity payload (or
 * rejects with a DeviceLinkError). The ECDH private key lives only in this
 * closure — it is never written anywhere.
 */
export async function createDeviceLink(): Promise<DeviceLinkSession> {
  const linkId = randomB64url(16);
  const ownerSecret = randomB64url(32);
  const pair = await generateKeyPair();
  const pub = await exportPub(pair);

  const { data, error } = await supabase.rpc("create_device_link", {
    p_link_id: linkId,
    p_owner_secret: ownerSecret,
    p_desktop_pub: JSON.stringify(pub),
  });
  if (error) {
    throw new Error("Couldn't reach the server to create a link code. Check your connection.");
  }
  if (data !== true) {
    throw new Error("Too many active link codes right now — wait a moment and try again.");
  }

  let settled = false;
  let timer = 0;
  let resolveWait: (v: LinkedIdentity) => void = () => undefined;
  let rejectWait: (e: DeviceLinkError) => void = () => undefined;
  const wait = new Promise<LinkedIdentity>((resolve, reject) => {
    resolveWait = resolve;
    rejectWait = reject;
  });
  // If the session dies before anyone awaits (modal closed mid-create), the
  // rejection still has an observer here so it never surfaces as an
  // unhandled rejection; real consumers of `wait` are unaffected.
  void wait.catch(() => undefined);

  const finish = (fn: () => void) => {
    if (settled) return;
    settled = true;
    window.clearInterval(timer);
    fn();
  };

  const startedAt = Date.now();
  timer = window.setInterval(() => {
    if (settled) return;
    // Server TTL (120 s) plus slack; the poll's own "expired" answer usually
    // lands first, this is just the backstop so the modal can never hang.
    if (Date.now() - startedAt > LINK_TTL_MS + 6000) {
      finish(() => rejectWait(new DeviceLinkError("expired")));
      return;
    }
    void (async () => {
      try {
        const { data, error: pollError } = await supabase.rpc("poll_device_link", {
          p_link_id: linkId,
          p_owner_secret: ownerSecret,
        });
        if (pollError || settled) return; // transient — keep polling
        const row = (Array.isArray(data) ? data[0] : data) as {
          status?: string;
          payload?: string;
        } | null;
        if (row?.status === "ready" && typeof row.payload === "string") {
          const linked = await decryptLinkPayload(row.payload, pair.privateKey, linkId);
          if (!linked) {
            // A poisoned payload won the row (first writer wins): the real
            // scanner was locked out with "already used" — fail fast so both
            // sides can start over with a fresh code.
            finish(() => rejectWait(new DeviceLinkError("failed")));
            return;
          }
          finish(() => resolveWait(linked));
          return;
        }
        if (row?.status === "expired") {
          finish(() => rejectWait(new DeviceLinkError("expired")));
        }
        // "waiting" → poll again
      } catch {
        /* transient — keep polling until the deadline */
      }
    })();
  }, POLL_INTERVAL_MS);

  return {
    qr: buildLinkQr(linkId, pub),
    wait,
    cancel: () => finish(() => rejectWait(new DeviceLinkError("canceled"))),
  };
}

/* ---------- scan side (device with identity) ---------- */

function pushErrorFor(status: string): string {
  switch (status) {
    case "already":
      return "That link code was already used — generate a new one on the other device.";
    case "expired":
      return "That link code has expired — generate a new one on the other device.";
    case "not_found":
      return "That link code wasn't found — generate a new one on the other device.";
    case "too_large":
      return "This backup is too large to link by QR — use your permanent access key instead.";
    default:
      return "Linking failed — try again, or use your permanent access key.";
  }
}

/**
 * Sends this device's identity (access key + encrypted backup token) to the
 * device showing `scanned`. Throws an Error with a user-facing message on
 * every failure path; resolves only when the server accepted the payload.
 */
export async function sendIdentityToLink(scanned: string): Promise<void> {
  const target = parseLinkQr(scanned);
  if (!target) throw new Error("That doesn't look like a HeyMamaEy link code.");

  const key = getPermanentKey();
  if (!key) throw new Error("This device has no identity to link yet.");
  let token: string;
  try {
    token = await getBackupPayload();
  } catch {
    throw new Error("Couldn't read this device's backup. Try again, or use your access key.");
  }

  let payload: string;
  try {
    const pair = await generateKeyPair();
    const myPub = await exportPub(pair);
    const aesKey = await deriveAesKey(pair.privateKey, target.pub, target.linkId);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource },
      aesKey,
      enc.encode(JSON.stringify({ v: 1, k: key, t: token })),
    );
    payload = JSON.stringify({
      v: 1,
      pub: myPub,
      iv: b64url(iv),
      ct: b64url(new Uint8Array(ct)),
    });
  } catch {
    throw new Error("That QR code isn't a valid link code. Ask for a fresh one.");
  }

  // Transient failures (network, rate bucket) retry; deterministic answers
  // from the server are final.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 700 * attempt));
    const { data, error } = await supabase.rpc("push_device_link_payload", {
      p_link_id: target.linkId,
      p_payload: payload,
    });
    if (error) continue;
    const status = String(data ?? "");
    if (status === "ok") return;
    if (status === "rate_limited") continue;
    throw new Error(pushErrorFor(status));
  }
  throw new Error("Couldn't reach the server — check your connection and try again.");
}
