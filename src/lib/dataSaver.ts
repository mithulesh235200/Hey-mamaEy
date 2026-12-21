/**
 * Media auto-download preference (WhatsApp's "Media auto-download"):
 *   "always" — photos/videos load themselves (the long-standing default).
 *   "wifi"   — auto-load on Wi-Fi/wired; on mobile data (or with the
 *              browser's Save-Data on) they wait for a tap.
 *   "never"  — always wait for a tap (videos wait for the play button).
 *
 * Stored as `heymamaey.autoDownload`; the legacy `heymamaey.dataSaver`
 * on/off flag still reads through as "never"/"always" for devices that
 * never touched the new setting. The value is broadcast through the shared
 * `heymamaey:preferences-updated` event, so every open view re-reads it.
 */

export type AutoDownloadMode = "always" | "wifi" | "never";

const KEY = "heymamaey.autoDownload";
const LEGACY_KEY = "heymamaey.dataSaver";

export function getAutoDownloadMode(): AutoDownloadMode {
  try {
    const value = localStorage.getItem(KEY);
    if (value === "always" || value === "wifi" || value === "never") return value;
    // Legacy data-saver ON held everything — same as "never".
    return localStorage.getItem(LEGACY_KEY) === "true" ? "never" : "always";
  } catch {
    return "always";
  }
}

/** True when the current network counts as mobile data (metered). The
 *  Network Information API only exists in Chromium; anywhere else (Safari,
 *  Firefox) this reports false — without evidence of metering, media keeps
 *  loading exactly like it always has. */
function isMetered(): boolean {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } })
    .connection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  return conn.type === "cellular";
}

/** Should chat photos/videos wait for a tap right now? */
export function shouldHoldMedia(): boolean {
  const mode = getAutoDownloadMode();
  if (mode === "never") return true;
  if (mode === "wifi") return isMetered();
  return false;
}

/** Listen for Wi-Fi ↔ mobile-data flips so held media re-evaluates
 *  ("Wi-Fi only" releases the tap-to-load box the moment Wi-Fi returns).
 *  Returns an unsubscribe function. */
export function onNetworkChange(fn: () => void): () => void {
  try {
    const conn = (navigator as Navigator & { connection?: EventTarget }).connection;
    if (!conn || typeof conn.addEventListener !== "function") return () => {};
    conn.addEventListener("change", fn);
    return () => conn.removeEventListener("change", fn);
  } catch {
    return () => {};
  }
}
