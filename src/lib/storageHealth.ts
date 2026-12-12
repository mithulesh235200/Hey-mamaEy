// Storage health: localStorage failures are silent almost everywhere in the
// app (drafts, schedules, offline queues, wallpapers, contact photos all
// swallow QuotaExceededError), so when the DEVICE fills up everything just
// quietly stops saving. This monitor measures origin usage and says so.

import { toast } from "sonner";

/** Warn once usage crosses this share of the origin quota. */
const WARN_RATIO = 0.85;
/** Re-measure every few minutes — filling up (or freeing space) takes a while. */
const CHECK_INTERVAL_MS = 5 * 60_000;
/** Stable id: at most one warning can ever be on screen. */
const TOAST_ID = "storage-health";

/** Live toast handle — non-null while the warning is showing. */
let warningToastId: string | number | null = null;

/**
 * Measure origin storage and show/dismiss the warning. Silent whenever the
 * browser can't measure (no API, denied permission) — a false "full" alarm
 * would be worse than none.
 */
export async function runStorageCheck(): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    if (typeof usage !== "number" || typeof quota !== "number" || quota <= 0) return;
    const low = usage / quota >= WARN_RATIO;
    if (low && warningToastId === null) {
      warningToastId = toast.warning("Device storage is almost full", {
        id: TOAST_ID,
        duration: Infinity,
        description:
          "Drafts, schedules and offline messages may stop saving. Free up space in Settings → Storage.",
      });
    } else if (!low && warningToastId !== null) {
      // Space freed up again — take the warning off the screen.
      toast.dismiss(warningToastId);
      warningToastId = null;
    }
  } catch {
    /* measurement blocked — stay quiet */
  }
}

/**
 * Start the periodic check (immediately + every 5 minutes). Returns the
 * cleanup for the effect that owns it. Safe to call once per app mount.
 */
export function startStorageHealthMonitor(): () => void {
  void runStorageCheck();
  const timer = window.setInterval(() => void runStorageCheck(), CHECK_INTERVAL_MS);
  return () => window.clearInterval(timer);
}
