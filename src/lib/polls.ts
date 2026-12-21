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
 * Optional marker line: this poll is an EVENT — its options are the fixed
 * RSVP tokens from rsvp.ts (`event:going` / `event:maybe` / `event:cant`)
 * and each language renders its own label at read time.
 */
export const EVENT_MARKER = "[EVENT]";

/**
 * Quiz marker line: `[QUIZ:<n>]` where `<n>` is the 1-based position of the
 * correct option (matching the numbers shown in the poll). The bare
 * `[QUIZ]` form (no number) still flags a quiz with nothing to reveal.
 */
const POLL_QUIZ_PREFIX = "[QUIZ";

/** Build the quiz marker line for a 0-based correct option index. */
export function quizMarker(correctIndex: number): string {
  return `${POLL_QUIZ_PREFIX}:${correctIndex + 1}]`;
}

/**
 * Parse a poll's text form, or null when it isn't a poll (≥2 options).
 * `multiple` is true when the creator allowed multiple answers, `closed`
 * when they ended voting, `anonymous` when voters opted to stay hidden,
 * `quiz` when it is a one-right-answer quiz with `correctIndex` (0-based,
 * null when the marker carried no number) — older polls without the
 * markers report false/null for all of them.
 */
export function readPoll(text: string) {
  const lines = text.split("\n");
  const match = lines[0]?.match(/^📊\s*\*\*POLL:\s*(.*?)\*\*$/);
  if (!match) return null;
  const markers = lines.slice(1).map((line) => line.trim());
  let quiz = false;
  let correctIndex: number | null = null;
  for (const marker of markers) {
    const quizMatch = marker.match(/^\[QUIZ(?::(\d+))?\]$/);
    if (!quizMatch) continue;
    quiz = true;
    const position = quizMatch[1] ? Number(quizMatch[1]) : Number.NaN;
    if (Number.isInteger(position) && position >= 1) correctIndex = position - 1;
  }
  // A quiz is one answer per person by construction — ignore a stray
  // [MULTIPLE] so the vote UI can never offer two choices.
  const multiple = !quiz && markers.includes(POLL_MULTIPLE_MARKER);
  const closed = markers.includes(POLL_CLOSED_MARKER);
  const anonymous = markers.includes(POLL_ANONYMOUS_MARKER);
  // An event is a flagged poll: its options are fixed RSVP tokens.
  const event = markers.includes(EVENT_MARKER);
  const options = lines
    .slice(1)
    .map((line) => line.match(/^\d+\.\s*(.+)$/)?.[1])
    .filter((value): value is string => Boolean(value));
  // A marker can point past the end (options were edited by hand): treat
  // that as "quiz without a known answer" rather than a wrong highlight.
  if (correctIndex !== null && correctIndex >= options.length) correctIndex = null;
  return options.length >= 2
    ? { question: match[1], options, multiple, closed, anonymous, quiz, correctIndex, event }
    : null;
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
