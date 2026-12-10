// Poll messages are plain text with a marker header; votes are separate
// hidden messages keyed by the poll's id. Shared by the message bubble,
// the "View votes" dialog and the chat list so the three never drift.

/** Prefix of a vote message: `__poll_vote__:<pollId>:<indices>`. */
export const POLL_VOTE_PREFIX = "__poll_vote__:";

/** Optional marker line: the poll accepts more than one answer per person. */
export const POLL_MULTIPLE_MARKER = "[MULTIPLE]";

/** Optional marker line: voters stay anonymous — only counts are ever shown. */
export const POLL_ANONYMOUS_MARKER = "[ANONYMOUS]";

/** Optional marker line: the creator closed the poll — no more votes. */
export const POLL_CLOSED_MARKER = "[CLOSED]";

/**
 * Parse a poll's text form, or null when it isn't a poll (≥2 options).
 * `multiple` is true when the creator allowed multiple answers, `closed`
 * when they ended voting, `anonymous` when voters opted to stay hidden —
 * older polls without the markers report false for all three.
 */
export function readPoll(text: string) {
  const lines = text.split("\n");
  const match = lines[0]?.match(/^📊\s*\*\*POLL:\s*(.*?)\*\*$/);
  if (!match) return null;
  const markers = lines.slice(1).map((line) => line.trim());
  const multiple = markers.includes(POLL_MULTIPLE_MARKER);
  const closed = markers.includes(POLL_CLOSED_MARKER);
  const anonymous = markers.includes(POLL_ANONYMOUS_MARKER);
  const options = lines
    .slice(1)
    .map((line) => line.match(/^\d+\.\s*(.+)$/)?.[1])
    .filter((value): value is string => Boolean(value));
  return options.length >= 2 ? { question: match[1], options, multiple, closed, anonymous } : null;
}

/**
 * Parse the indices part of a vote body (everything after `<pollId>:`).
 * Single-answer votes store `3`; multi-answer votes store sorted `0,2`.
 * Garbage entries are dropped; an empty result means "no valid choice".
 */
export function parseVoteIndices(raw: string): number[] {
  return raw
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isInteger(value) && value >= 0);
}
