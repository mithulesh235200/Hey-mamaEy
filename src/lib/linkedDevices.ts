// WhatsApp-style linked devices: a computer linked by QR registers itself
// here so the phone can list it and log it out remotely — leaving a linked
// desktop signed in forever is not safe.
//
// Verification model (the app has no accounts/sessions, so the permanent
// access key is the only shared secret):
//   * owner_hash = PBKDF2-SHA256(access key, fixed salt, 150k) — a verifier,
//     not the key. Both the phone and the linked computer can derive it; the
//     server stores only the hash, so list/revoke are gated on possession of
//     the key. Knowing someone's MAMA-… identity code (every chat partner
//     does) grants nothing.
//   * device_id (128 random bits) is the capability for the 30s poll.
//   * When the phone revokes, the desktop's next poll wipes its local
//     identity via the same forgetIdentity() path as "Erase identity".
//
// The flag key follows the heymamaey.* convention, so the duress vault sweeps
// it together with the identity it belongs to.

import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { deriveUserIdFromAccessKey } from "./accessKey";
import { forgetIdentity, getPermanentKey } from "./heymama";

const FLAG_KEY = "heymamaey.linkeddev.v1";
const POLL_INTERVAL_MS = 30_000;
const PBKDF2_SALT = "heymamaey-linked-devices-v1";

export type LinkedDeviceFlag = { id: string; name: string };
export type LinkedDeviceRow = {
  device_id: string;
  device_name: string;
  created_at: string;
  last_seen_at: string;
};

/* ---------- local flag (is THIS device a linked one?) ---------- */

export function readLinkedDeviceFlag(): LinkedDeviceFlag | null {
  try {
    const raw = localStorage.getItem(FLAG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: unknown; name?: unknown };
    if (typeof parsed.id !== "string" || typeof parsed.name !== "string") return null;
    return { id: parsed.id, name: parsed.name };
  } catch {
    return null;
  }
}

function writeLinkedDeviceFlag(flag: LinkedDeviceFlag): void {
  try {
    localStorage.setItem(FLAG_KEY, JSON.stringify(flag));
  } catch {
    /* storage full/blocked — device just won't be remotely manageable */
  }
}

function clearLinkedDeviceFlag(): void {
  try {
    localStorage.removeItem(FLAG_KEY);
  } catch {
    /* ignore */
  }
}

/* ---------- helpers ---------- */

function randomId(): string {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  return [...buf]
    .map((b) => b.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 22);
}

/** "Chrome on Windows" — enough to recognise a device in the list. */
function guessDeviceName(): string {
  if (typeof navigator === "undefined") return "Linked device";
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "device";
  return `${browser} on ${os}`;
}

/** PBKDF2-SHA256(access key) verifier — never the key itself. */
async function ownerHash(key: string): Promise<string> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(key), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(PBKDF2_SALT),
      iterations: 150_000,
      hash: "SHA-256",
    },
    base,
    256,
  );
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The identity context for RPCs, or null when this device has none. */
async function identityContext(): Promise<{ userId: string; hash: string } | null> {
  const key = getPermanentKey();
  if (!key) return null;
  try {
    return { userId: deriveUserIdFromAccessKey(key), hash: await ownerHash(key) };
  } catch {
    return null;
  }
}

/* ---------- RPCs ---------- */

/**
 * Registers THIS device after a QR link (fresh device id every link) and
 * stores the local flag that arms the revocation poll. Never throws; returns
 * false when the device could not be made remotely manageable.
 */
export async function registerLinkedDevice(): Promise<boolean> {
  try {
    const ctx = await identityContext();
    if (!ctx) return false;
    const id = randomId();
    const name = guessDeviceName();
    const { data, error } = await supabase.rpc("register_linked_device", {
      p_user_id: ctx.userId,
      p_device_id: id,
      p_device_name: name,
      p_owner_hash: ctx.hash,
    });
    if (error || data !== true) {
      console.warn("[linked-devices] register failed", error?.message ?? data);
      return false;
    }
    writeLinkedDeviceFlag({ id, name });
    return true;
  } catch (err) {
    console.warn("[linked-devices] register error", err);
    return false;
  }
}

/** Devices linked to this identity (empty without an identity or on error). */
export async function listLinkedDevices(): Promise<LinkedDeviceRow[]> {
  try {
    const ctx = await identityContext();
    if (!ctx) return [];
    const { data, error } = await supabase.rpc("list_linked_devices", {
      p_user_id: ctx.userId,
      p_owner_hash: ctx.hash,
    });
    if (error || !Array.isArray(data)) return [];
    return data as LinkedDeviceRow[];
  } catch {
    return [];
  }
}

/** Remotely logs one linked device out (marks the row revoked). */
export async function revokeLinkedDevice(deviceId: string): Promise<boolean> {
  try {
    const ctx = await identityContext();
    if (!ctx) return false;
    const { data, error } = await supabase.rpc("revoke_linked_device", {
      p_user_id: ctx.userId,
      p_device_id: deviceId,
      p_owner_hash: ctx.hash,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** The linked device's own 30s heartbeat: 'active' | 'revoked' | 'missing'. */
async function checkMyLinkStatus(): Promise<"active" | "revoked" | "missing"> {
  try {
    const flag = readLinkedDeviceFlag();
    if (!flag) return "missing";
    const { data, error } = await supabase.rpc("check_linked_device", {
      p_device_id: flag.id,
    });
    if (error) return "active"; // transient network failure ≠ revocation
    const status = String(data ?? "");
    return status === "active" || status === "revoked" ? status : "missing";
  } catch {
    return "active";
  }
}

/**
 * This device's own logout: revokes its row (best effort, so the phone's
 * list doesn't keep a ghost), clears the flag, then forgets the identity —
 * the same wipe as "Erase identity from this device".
 */
export async function logoutThisLinkedDevice(): Promise<void> {
  const flag = readLinkedDeviceFlag();
  if (flag) {
    try {
      const ctx = await identityContext();
      if (ctx) {
        await supabase.rpc("revoke_linked_device", {
          p_user_id: ctx.userId,
          p_device_id: flag.id,
          p_owner_hash: ctx.hash,
        });
      }
    } catch {
      /* best effort — the local wipe below still happens */
    }
    clearLinkedDeviceFlag();
  }
  forgetIdentity();
}

/* ---------- revocation poll (mounted once, in the app root) ---------- */

/**
 * While THIS device is QR-linked, heartbeat every 30s. A 'revoked' answer
 * wipes the local identity immediately — the phone's Log out button takes
 * effect on the desktop's next tick (or its next open, via the mount check).
 * 'missing' is ignored: the server only ever revokes, never deletes, so a
 * missing row means tampering, not a logout — fail safe by doing nothing.
 */
export function useLinkedDeviceRevocation(userId: string): void {
  useEffect(() => {
    if (!userId) return;
    if (!readLinkedDeviceFlag()) return;
    let alive = true;

    const check = async () => {
      // Hidden tab: the signed-out check can wait — the interval resumes
      // the moment the tab is visible again.
      if (document.hidden) return;
      const status = await checkMyLinkStatus();
      if (!alive || status !== "revoked") return;
      clearLinkedDeviceFlag();
      forgetIdentity();
      toast.error("Signed out", {
        description: "This device was logged out from your phone.",
      });
    };

    void check();
    const timer = window.setInterval(() => {
      void check();
    }, POLL_INTERVAL_MS);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [userId]);
}
