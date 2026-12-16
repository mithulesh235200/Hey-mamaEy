/**
 * First-run (one-time) "back up your permanent key" nudge.
 *
 * The flag lives in localStorage: it starts unset (show the nudge) and is
 * set to "done" either when the user dismisses the card ("Later") or when
 * they actually copy the key / full backup in Settings. One flag covers
 * both outcomes — after that the card never returns on this device.
 *
 * Dismiss and backup both broadcast KEY_BACKUP_DONE_EVENT so every mounted
 * copy of the card (sidebar + mobile home are both in the DOM) hides at
 * once instead of waiting for a remount.
 */
const KEY_BACKUP_NUDGE_KEY = "heymamaey.keyBackupNudge.v1";

export const KEY_BACKUP_DONE_EVENT = "heymamaey:key-backup-done";

export function shouldShowKeyBackupNudge(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEY_BACKUP_NUDGE_KEY) !== "done";
  } catch {
    // Storage denied — never nag about a nudge we can't track.
    return false;
  }
}

function finishKeyBackupNudge(): void {
  try {
    window.localStorage.setItem(KEY_BACKUP_NUDGE_KEY, "done");
  } catch {
    /* storage full/denied — best-effort */
  }
  try {
    window.dispatchEvent(new Event(KEY_BACKUP_DONE_EVENT));
  } catch {
    /* non-browser env */
  }
}

/** "Later" — stop showing the nudge on this device. */
export function dismissKeyBackupNudge(): void {
  finishKeyBackupNudge();
}

/** Called when the user copies the permanent key or the backup payload. */
export function markKeyBackupDone(): void {
  finishKeyBackupNudge();
}
