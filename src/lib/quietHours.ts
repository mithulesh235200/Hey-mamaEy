// Quiet hours: one daily window where EVERY notification is silenced —
// the in-app chime, the desktop notification, the foreground toast and
// the background push. The schedule rides the push-token row to the
// server (lib/push.ts syncPushMutes), so a phone in this window stays
// silent even while the app is closed.
//
// Device-local by design: each device keeps its own window and re-sends
// its UTC offset on every sync, so travel and DST just work.

const KEY = "heymamaey.quietHours";

export type QuietHours = {
  enabled: boolean;
  /** "HH:MM" (00:00–23:59), device-local wall clock. */
  start: string;
  end: string;
  /** Minutes east of UTC at last sync — only the server needs this. */
  offsetMin: number;
};

export const DEFAULT_QUIET: QuietHours = {
  enabled: false,
  start: "22:00",
  end: "07:00",
  offsetMin: -new Date().getTimezoneOffset(),
};

const HM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function validTime(value: unknown): value is string {
  return typeof value === "string" && HM.test(value);
}

/** Reads the saved schedule; anything corrupt falls back to the default. */
export function getQuietHours(): QuietHours {
  if (typeof window === "undefined") return { ...DEFAULT_QUIET };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_QUIET };
    const parsed = JSON.parse(raw) as Partial<QuietHours>;
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof parsed.enabled !== "boolean" ||
      !validTime(parsed.start) ||
      !validTime(parsed.end) ||
      typeof parsed.offsetMin !== "number" ||
      !Number.isFinite(parsed.offsetMin)
    ) {
      return { ...DEFAULT_QUIET };
    }
    return {
      enabled: parsed.enabled,
      start: parsed.start,
      end: parsed.end,
      offsetMin: parsed.offsetMin,
    };
  } catch {
    return { ...DEFAULT_QUIET };
  }
}

export function setQuietHours(next: QuietHours): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full/blocked — schedule stays at its previous value */
  }
}

/** Is `localMin` (minutes since midnight) inside the window? Handles
 *  windows that cross midnight (22:00 → 07:00) and rejects empty ones. */
function inWindow(localMin: number, start: string, end: string): boolean {
  const s = HM.exec(start);
  const e = HM.exec(end);
  if (!s || !e) return false;
  const sm = Number(s[1]) * 60 + Number(s[2]);
  const em = Number(e[1]) * 60 + Number(e[2]);
  if (sm === em) return false;
  return sm < em ? localMin >= sm && localMin < em : localMin >= sm || localMin < em;
}

/** Client-side check: is NOW inside quiet hours on this device? */
export function isQuietNow(q: QuietHours = getQuietHours(), now: Date = new Date()): boolean {
  if (!q.enabled) return false;
  return inWindow(now.getHours() * 60 + now.getMinutes(), q.start, q.end);
}

/** The payload pushed to the server — offset captured fresh at sync time. */
export function quietPayload(q: QuietHours = getQuietHours()): QuietHours {
  return { ...q, offsetMin: -new Date().getTimezoneOffset() };
}
