/**
 * Live location sharing (WhatsApp-style).
 *
 * A live share is an ordinary📍 location message whose locationName carries a
 * machine-readable lease: `🔴 Live location ⏳<deadline>[#<endsAt>]`.
 * The sharing device re-edits the message every ~30s with fresh coordinates
 * and a renewed10-minute deadline, so every other device can tell "still
 * moving" from "frozen" purely from the name — no server changes, no extra
 * tables. When sharing stops (or the timer runs out) the name is edited to
 * "Live location ended" and the pin freezes in place.
 *
 * Device-local bookkeeping (which message this device is responsible for
 * updating, and when its optional timer ends) lives in localStorage and is
 * wiped with the identity.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { Message } from "./heymama";

const KEY = "heymamaey.liveLocation.v1";
const EVENT = "heymamaey:live-location-updated";

/** How long a pin counts as "live" without a refresh edit (the lease). */
const LEASE_MS = 10 * 60_000;
/** Minimum gap between coordinate updates from the ticker. */
const UPDATE_EVERY_MS = 30_000;
const TICK_MS = 10_000;

export const ENDED_NAME = "Live location ended";

export type LiveShare = {
  messageId: string;
  spaceId: string;
  /** null = sharing until manually stopped. */
  endsAt: number | null;
  lastLat: number;
  lastLng: number;
  lastSentAt: number;
};

export const LIVE_DURATION_OPTIONS: { label: string; ms: number | null }[] = [
  { label: "15 minutes", ms: 15 * 60_000 },
  { label: "1 hour", ms: 60 * 60_000 },
  { label: "Until I stop", ms: null },
];

/* ---------- storage ---------- */

function isShare(value: unknown): value is LiveShare {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v["messageId"] === "string" &&
    typeof v["spaceId"] === "string" &&
    (v["endsAt"] === null || typeof v["endsAt"] === "number") &&
    typeof v["lastLat"] === "number" &&
    typeof v["lastLng"] === "number" &&
    typeof v["lastSentAt"] === "number"
  );
}

function readShares(): LiveShare[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isShare);
  } catch {
    return [];
  }
}

function writeShares(list: LiveShare[]): void {
  try {
    if (list.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full — the monitor warns separately */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function clearLiveShares(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* ignore */
  }
}

/* ---------- wire format ---------- */

const LIVE_NAME_RE = /^🔴 Live location ⏳(\d+)(?:#(\d+))?$/;

export type LiveName = {
  /** While now < deadline the pin is considered live by other devices. */
  deadline: number;
  /** Display end; null = until the sharer stops. */
  endsAt: number | null;
};

export function parseLiveName(name: string | undefined): LiveName | null {
  if (!name) return null;
  const match = LIVE_NAME_RE.exec(name);
  if (!match || match[1] === undefined) return null;
  const deadline = Number(match[1]);
  if (!Number.isFinite(deadline)) return null;
  const endsRaw = match[2];
  const endsAt = endsRaw === undefined ? null : Number(endsRaw);
  return {
    deadline,
    endsAt: endsAt !== null && Number.isFinite(endsAt) && endsAt > 0 ? endsAt : null,
  };
}

export function buildLiveName(endsAt: number | null, now = Date.now()): string {
  const lease = now + LEASE_MS;
  const deadline = endsAt !== null && endsAt < lease ? endsAt : lease;
  return endsAt === null
    ? `🔴 Live location ⏳${deadline}`
    : `🔴 Live location ⏳${deadline}#${endsAt}`;
}

function locationWire(lat: number, lng: number, name: string): string {
  return `__location__:${lat},${lng}|${name}`;
}

/* ---------- display helpers ---------- */

export type LiveViewState = {
  active: boolean;
  endsAt: number | null;
  label: string;
};

/** null when the message was never a live share. */
export function liveViewFor(message: Message, now: number): LiveViewState | null {
  const parsed = parseLiveName(message.locationName);
  if (!parsed) return null;
  const timedOver = parsed.endsAt !== null && now >= parsed.endsAt;
  const active = now < parsed.deadline && !timedOver;
  const label = active
    ? "🔴 Live location"
    : timedOver
      ? "Live location ended"
      : "Live location paused";
  return { active, endsAt: parsed.endsAt, label };
}

/** Chat-list preview line for an actively-moving share, else null. */
export function livePreviewLabel(message: Message): string | null {
  const view = liveViewFor(message, Date.now());
  return view && view.active ? "📍 Live location" : null;
}

export function formatClockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatLiveCountdown(endsAt: number, now: number): string {
  const left = Math.max(0, endsAt - now);
  const minutes = Math.floor(left / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/* ---------- hooks ---------- */

export function useLiveShares(): LiveShare[] {
  const [list, setList] = useState<LiveShare[]>(() => readShares());
  useEffect(() => {
    const sync = () => setList(readShares());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return list;
}

export function useLiveShare(messageId: string): LiveShare | null {
  const list = useLiveShares();
  return list.find((share) => share.messageId === messageId) ?? null;
}

/* ---------- geolocation ---------- */

type FixResult = { lat: number; lng: number } | { code: "denied" | "unavailable" };

function requestFix(): Promise<FixResult> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve({ code: "unavailable" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => resolve({ code: err.code === 1 ? "denied" : "unavailable" }),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 15_000 },
    );
  });
}

/* ---------- start / stop ---------- */

export type LiveStartResult = { ok: true } | { ok: false; code: "denied" | "unavailable" | "send" };

export async function startLiveLocation(
  spaceId: string,
  endsAt: number | null,
): Promise<LiveStartResult> {
  if (typeof window === "undefined") return { ok: false, code: "unavailable" };
  const fix = await requestFix();
  if ("code" in fix) return { ok: false, code: fix.code };

  const hm = await import("./heymama");
  // One live share per chat: quietly retire anything older first.
  for (const old of readShares().filter((share) => share.spaceId === spaceId)) {
    await stopLiveShare(old.messageId);
  }

  const sent = await hm.sendMessage({
    spaceId,
    kind: "location",
    latitude: fix.lat,
    longitude: fix.lng,
    locationName: buildLiveName(endsAt),
  });
  if (!sent || typeof sent !== "object") return { ok: false, code: "send" };

  writeShares([
    ...readShares(),
    {
      messageId: sent.id,
      spaceId,
      endsAt,
      lastLat: fix.lat,
      lastLng: fix.lng,
      lastSentAt: Date.now(),
    },
  ]);
  ensureTicker();
  return { ok: true };
}

export async function stopLiveShare(messageId: string): Promise<boolean> {
  const hm = await import("./heymama");
  const list = readShares();
  const share = list.find((item) => item.messageId === messageId);
  const msg = hm.store.get().messages.find((item) => item.id === messageId);
  const lat = share?.lastLat ?? msg?.latitude;
  const lng = share?.lastLng ?? msg?.longitude;
  if (lat === undefined || lng === undefined) return false;
  const spaceId = share?.spaceId ?? msg?.spaceId;
  if (!spaceId) return false;
  const ok = await hm.editMessage(messageId, spaceId, locationWire(lat, lng, ENDED_NAME));
  if (!ok) return false;
  if (share) writeShares(list.filter((item) => item.messageId !== messageId));
  return true;
}

/* ---------- ticker ---------- */

let tickerId: number | null = null;
let ticking = false;

function ensureTicker(): void {
  if (tickerId !== null || typeof window === "undefined") return;
  tickerId = window.setInterval(() => void tickLive(), TICK_MS);
}

function setIdle(list: LiveShare[]): void {
  if (list.length === 0 && tickerId !== null) {
    window.clearInterval(tickerId);
    tickerId = null;
  }
}

async function tickLive(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const list = readShares();
    if (list.length === 0) {
      setIdle(list);
      return;
    }
    const hm = await import("./heymama");
    const now = Date.now();
    const messages = hm.store.get().messages;
    const kept: LiveShare[] = [];

    for (const share of list) {
      const msg = messages.find((item) => item.id === share.messageId);
      // Deleted (here or elsewhere) — nothing left to update.
      if (!msg) continue;
      // Ended from another device — drop the local record silently.
      if (!parseLiveName(msg.locationName)) continue;

      const lat = msg.latitude ?? share.lastLat;
      const lng = msg.longitude ?? share.lastLng;

      if (share.endsAt !== null && now >= share.endsAt) {
        // Timer over: freeze the pin with one final edit (best effort).
        void hm.editMessage(share.messageId, share.spaceId, locationWire(lat, lng, ENDED_NAME));
        continue;
      }
      if (now - share.lastSentAt < UPDATE_EVERY_MS) {
        kept.push(share);
        continue;
      }

      const fix = await requestFix();
      if ("code" in fix) {
        if (fix.code === "denied") {
          // Permission revoked mid-share: freeze it and say why.
          toast.error("Location access lost", {
            description: "Live location stopped — allow location access to share again.",
          });
          void hm.editMessage(share.messageId, share.spaceId, locationWire(lat, lng, ENDED_NAME));
        }
        // unavailable: keep the share and retry on the next tick.
        if (fix.code === "unavailable") kept.push(share);
        continue;
      }

      const edited = await hm.editMessage(
        share.messageId,
        share.spaceId,
        locationWire(fix.lat, fix.lng, buildLiveName(share.endsAt, now)),
      );
      if (!edited) {
        // Offline or RPC failure — retry next tick with the old lease.
        kept.push(share);
        continue;
      }
      kept.push({ ...share, lastLat: fix.lat, lastLng: fix.lng, lastSentAt: now });
    }

    writeShares(kept);
    setIdle(kept);
  } finally {
    ticking = false;
  }
}

// A share can outlive a reload: restart the ticker whenever the module loads
// with work waiting (same pattern as the scheduled-message queue).
if (typeof window !== "undefined" && readShares().length > 0) ensureTicker();
