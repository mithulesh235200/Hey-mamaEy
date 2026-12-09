// Poll messages are plain text with a marker header; votes are separate
// hidden messages keyed by the poll's id. Shared by the message bubble,
// the "View votes" dialog and the chat list so the three never drift.

/** Prefix of a vote message: `__poll_vote__:<pollId>:<optionIndex>`. */
export const POLL_VOTE_PREFIX = "__poll_vote__:";

/** Parse a poll's text form, or null when it isn't a poll (≥2 options). */
export function readPoll(text: string) {
  const lines = text.split("\n");
  const match = lines[0]?.match(/^📊\s*\*\*POLL:\s*(.*?)\*\*$/);
  if (!match) return null;
  const options = lines
    .slice(1)
    .map((line) => line.match(/^\d+\.\s*(.+)$/)?.[1])
    .filter((value): value is string => Boolean(value));
  return options.length >= 2 ? { question: match[1], options } : null;
}
