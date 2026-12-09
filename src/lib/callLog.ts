// Call history rows: a call that happened drops a hidden-marker text message
// into the chat (same mechanism as poll votes), and every device renders it
// as a centered 📞/📹 row. Only the caller writes it — once per callId — so
// the shared message shows up for both sides without duplicates.

/** Prefix of a call-log message: `__call_log__:<mode>:<seconds>`. */
export const CALL_LOG_PREFIX = "__call_log__:";

export type CallLog = {
  mode: "voice" | "video";
  /** Seconds the call was connected; 0 means it never connected (missed). */
  seconds: number;
};

/** Parse a call-log marker, or null when the text isn't one. */
export function parseCallLog(text: string | null | undefined): CallLog | null {
  if (!text?.startsWith(CALL_LOG_PREFIX)) return null;
  const [mode, rawSeconds] = text.slice(CALL_LOG_PREFIX.length).split(":");
  if (mode !== "voice" && mode !== "video") return null;
  const seconds = Number(rawSeconds);
  return { mode, seconds: Number.isInteger(seconds) && seconds > 0 ? seconds : 0 };
}

/** `2:41` / `1:02:03`, or `missed` when the call never connected. */
export function formatCallDuration(seconds: number): string {
  if (seconds <= 0) return "missed";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Human label: `Voice call · 2:41` / `Video call · missed`. */
export function formatCallLog(log: CallLog): string {
  const name = log.mode === "video" ? "Video call" : "Voice call";
  return `${name} · ${formatCallDuration(log.seconds)}`;
}
