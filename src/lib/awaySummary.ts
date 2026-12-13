// "While you were away": a one-shot summary of what OTHERS sent since your
// last visit to a chat. Pure client-side — it reads the same last-read
// timestamp the unread badge already uses, so the numbers always agree.
//
// Counting rules mirror getUnreadCount exactly (own messages, hidden game /
// draw-guess controls and poll votes never count), plus two extras: call-log
// rows are reported as calls instead of messages, and poll CARDS do count —
// a poll someone posted is exactly the kind of thing you want to know about.

import type { Message } from "./heymama";
import { isGameControl } from "./games";
import { isDrawGuessControl } from "./drawGuess";
import { POLL_VOTE_PREFIX } from "./polls";
import { CALL_LOG_PREFIX, parseCallLog } from "./callLog";

/** Matches http(s):// or www. at a word boundary (same rule as chat filters). */
const LINK_RE = /\b(?:https?:\/\/|www\.)\S+/i;

/** Card marker written when someone creates a poll. */
const POLL_CARD_PREFIX = "📊 **POLL:";

/** Cap on the sender-name list so a noisy group can't make the strip huge. */
const MAX_SENDERS = 12;

export type AwaySummary = {
  /** The last-read moment this summary is "since". */
  since: number;
  /** Oldest missed message — the jump target for "Jump to first". */
  firstMessageId: string;
  /** Missed messages after all exclusions (what the badge counts). */
  total: number;
  /** Unique senders, most active first. */
  senders: string[];
  photos: number;
  videos: number;
  links: number;
  files: number;
  polls: number;
  /** Call-log rows from others (any duration). */
  calls: number;
  /** Of those, calls that never connected. */
  missedCalls: number;
};

/**
 * Summarise the messages missed since `lastRead`, or null when there is
 * nothing to say: no previous visit (`lastRead` is 0 — "away" needs a
 * reference point) or no missed messages at all.
 */
export function buildAwaySummary(
  messages: Message[],
  userId: string,
  lastRead: number,
): AwaySummary | null {
  if (!Number.isFinite(lastRead) || lastRead <= 0) return null;

  const missed: Message[] = [];
  const senderCounts = new Map<string, number>();
  let photos = 0;
  let videos = 0;
  let links = 0;
  let files = 0;
  let polls = 0;
  let calls = 0;
  let missedCalls = 0;

  for (const m of messages) {
    if (m.authorId === userId || m.createdAt <= lastRead) continue;

    // Call rows are events, not messages: report them separately so the
    // strip can say "1 missed call" instead of burying it in the total.
    const call = parseCallLog(m.text);
    if (call || (m.text ?? "").startsWith(CALL_LOG_PREFIX)) {
      if (call) {
        calls += 1;
        if (call.seconds === 0) missedCalls += 1;
      }
      continue;
    }
    // Hidden control spam never counts — same rule as the unread badge.
    if (isGameControl(m.text) || isDrawGuessControl(m.text)) continue;
    if ((m.text ?? "").startsWith(POLL_VOTE_PREFIX)) continue;

    missed.push(m);
    const name = (m.authorName ?? "").trim() || "Someone";
    senderCounts.set(name, (senderCounts.get(name) ?? 0) + 1);

    if (m.kind === "image") {
      photos += 1;
    } else if (m.kind === "video") {
      videos += 1;
    } else if (m.kind === "file" || m.kind === "p2p_file") {
      const mime = m.mimeType ?? m.p2pMimeType ?? "";
      if (mime.startsWith("image/")) photos += 1;
      else if (mime.startsWith("video/")) videos += 1;
      else files += 1;
    } else if (
      m.kind === "text" &&
      m.text &&
      !m.locked &&
      !m.text.startsWith("__enc1__.") &&
      LINK_RE.test(m.text)
    ) {
      links += 1;
    }
    if ((m.text ?? "").startsWith(POLL_CARD_PREFIX)) polls += 1;
  }

  if (missed.length === 0) return null;
  missed.sort((a, b) => a.createdAt - b.createdAt);

  const senders = Array.from(senderCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, MAX_SENDERS);

  return {
    since: lastRead,
    firstMessageId: missed[0]?.id ?? "",
    total: missed.length,
    senders,
    photos,
    videos,
    links,
    files,
    polls,
    calls,
    missedCalls,
  };
}
