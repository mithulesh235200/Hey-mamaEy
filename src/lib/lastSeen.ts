// Gap L: online / last seen.
//
// "online" is answered LIVE by the realtime presence channel in ChatPanel —
// this file only owns the persisted half: writing OUR stamp (so friends can
// see when we left) and reading THEIRS (so we can say "last seen 14:32"
// after they disconnect). The stamp lives on the user_profiles row; both
// functions below are best-effort — a failed heartbeat must never break the
// chat, so every call swallows its error.
import { supabase } from "@/integrations/supabase/client";

/** Heartbeat throttle: one write per user per minute, at most. */
const TOUCH_MIN_GAP_MS = 60_000;
/** After a FAILED write, allow a retry this soon (not a full minute). */
const TOUCH_RETRY_GAP_MS = 10_000;
/** Read throttle: the header doesn't need fresher data than this. */
const FETCH_MIN_GAP_MS = 20_000;

let lastTouchAt = 0;
let lastFetchAt = 0;

/**
 * Stamp "I am/was here now". Call freely — it no-ops inside the throttle
 * window unless `force` (tab hidden / page closing) is set.
 */
export async function touchLastSeen(userId: string, force = false): Promise<void> {
  const uid = (userId ?? "").trim();
  if (!uid) return;
  const now = Date.now();
  if (!force && now - lastTouchAt < TOUCH_MIN_GAP_MS) return;
  lastTouchAt = now;
  try {
    const { error } = await supabase.rpc("touch_last_seen", { p_user_id: uid });
    if (error) throw new Error(error.message); // server refused the write
  } catch {
    // The stamp never landed (offline / RPC refused): give the throttle
    // window back early so the next call retries within TOUCH_RETRY_GAP_MS
    // instead of waiting a full minute — held to the short gap so a dead
    // network isn't hammered with attempts every call.
    lastTouchAt = now - TOUCH_MIN_GAP_MS + TOUCH_RETRY_GAP_MS;
  }
}

/**
 * Batch "when were these people last seen" → `{ userId: epochMs }`.
 * Throttled so the chat header can poll without hammering the database.
 */
export async function fetchLastSeen(userIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(userIds.map((id) => (id ?? "").trim()).filter(Boolean))];
  if (ids.length === 0) return {};
  const now = Date.now();
  if (now - lastFetchAt < FETCH_MIN_GAP_MS) return {};
  lastFetchAt = now;
  try {
    const { data, error } = await supabase.rpc("get_last_seen", { p_user_ids: ids });
    if (error || !data) return {};
    const out: Record<string, number> = {};
    for (const row of data) {
      const at = Date.parse(row.last_seen_at);
      if (!Number.isNaN(at)) out[row.user_id] = at;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * WhatsApp-style label: "last seen today at 14:32" / "last seen yesterday" /
 * "last seen 12 Dec at 09:05". Callers that know the person is online show
 * "online" instead and never call this.
 */
export function lastSeenLabel(at: number): string {
  const when = new Date(at);
  const now = new Date();
  const diff = now.getTime() - at;
  if (diff >= 0 && diff < 60_000) return "last seen just now";
  const time = when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (when.toDateString() === now.toDateString()) return `last seen today at ${time}`;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (when.toDateString() === yesterday.toDateString()) return "last seen yesterday";
  const day = when.toLocaleDateString([], { day: "numeric", month: "short" });
  return `last seen ${day} at ${time}`;
}
