// Draw & Guess — Pictionary for one chat.
//
// The card is a plain text message with a marker header (the way polls and
// games are), and each finished round is a separate HIDDEN message keyed by
// the card's id (the way poll votes are) — so scores survive reloads with
// zero server changes. The secret word NEVER travels over the wire: the
// drawer's device picks it locally and only reveals it when the round ends.

/** Result message: `__dng__:<cardId>:<round>:<drawerId>:<guesserId>:<guesserName>:<winnerId>:<word>`. */
export const DRAWGUESS_PREFIX = "__dng__:";

/** Card header line: `🎨 **DRAW & GUESS**` — readable in exports/search. */
const CARD_RE = /^🎨\s*\*\*DRAW & GUESS\*\*$/;

/** Seconds each round lasts before the drawer wins on time. */
export const ROUND_SECONDS = 60;

/** Easy-to-draw words — single concepts, no fine detail needed. */
export const DRAW_WORDS: readonly string[] = [
  "cat",
  "dog",
  "sun",
  "moon",
  "tree",
  "house",
  "car",
  "bike",
  "fish",
  "bird",
  "flower",
  "apple",
  "banana",
  "star",
  "heart",
  "clock",
  "key",
  "umbrella",
  "hat",
  "shoe",
  "ball",
  "balloon",
  "cake",
  "pizza",
  "burger",
  "cookie",
  "cup",
  "fork",
  "table",
  "chair",
  "bed",
  "door",
  "window",
  "book",
  "pencil",
  "phone",
  "computer",
  "camera",
  "guitar",
  "rocket",
  "boat",
  "train",
  "plane",
  "cloud",
  "rain",
  "snow",
  "mountain",
  "river",
  "eye",
  "nose",
  "mouth",
  "hand",
  "glasses",
  "crown",
  "sword",
  "shield",
  "lighthouse",
  "dinosaur",
  "elephant",
  "giraffe",
  "penguin",
  "butterfly",
  "snail",
  "robot",
  "ghost",
  "snowman",
  "present",
  "kite",
  "tent",
  "campfire",
  "ice cream",
  "hamburger",
  "rainbow",
  "telephone",
  "toothbrush",
  "sandwich",
  "spider",
  "monkey",
  "owl",
];

/**
 * Structural view of a message. Deliberately NOT imported from heymama:
 * heymama imports THIS module for the unread filter, and a cycle would be
 * nasty to untangle. `Message` satisfies it structurally.
 */
type DngMessage = {
  id: string;
  authorId: string;
  authorName?: string;
  text?: string;
  createdAt: number;
};

/** The text of a fresh draw-and-guess card. */
export function drawGuessCardText(): string {
  return "🎨 **DRAW & GUESS**";
}

/** True when a message is a draw-and-guess card. */
export function isDrawGuessCard(text: string | null | undefined): boolean {
  if (!text) return false;
  return CARD_RE.test(text.trim());
}

/** True for the hidden result messages that drive scores. */
export function isDrawGuessControl(text: string | null | undefined): boolean {
  return Boolean(text) && text!.startsWith(DRAWGUESS_PREFIX);
}

/** Chat-list preview: cards AND their hidden results read alike. */
export function drawGuessPreviewLabel(text: string | null | undefined): string | null {
  if (isDrawGuessCard(text)) return "🎨 Draw & Guess";
  if (isDrawGuessControl(text)) return "🎨 Draw & Guess";
  return null;
}

/** Strip the characters that would break the `:`-separated marker. */
function field(value: string, max: number): string {
  return value
    .replace(/[:\n\r]/g, " ")
    .trim()
    .slice(0, max);
}

/** Body of the hidden "round N finished" message (sent by the drawer). */
export function dngResultText(args: {
  cardId: string;
  round: number;
  drawerId: string;
  guesserId: string;
  guesserName: string;
  winnerId: string;
  word: string;
}): string {
  return (
    `${DRAWGUESS_PREFIX}${field(args.cardId, 64)}:${args.round}:` +
    `${field(args.drawerId, 64)}:${field(args.guesserId, 64)}:` +
    `${field(args.guesserName, 40)}:${field(args.winnerId, 64)}:${field(args.word, 60)}`
  );
}

export type DngResult = {
  cardId: string;
  round: number;
  drawerId: string;
  guesserId: string;
  guesserName: string;
  winnerId: string;
  word: string;
};

/** Parses a hidden result message, or null when the text isn't one. */
export function parseDngResult(text: string | null | undefined): DngResult | null {
  if (!text || !text.startsWith(DRAWGUESS_PREFIX)) return null;
  const parts = text.slice(DRAWGUESS_PREFIX.length).split(":");
  if (parts.length < 7) return null;
  const round = Number(parts[1]);
  if (!Number.isInteger(round) || round < 1 || round > 100000) return null;
  const cardId = parts[0] ?? "";
  const drawerId = parts[2] ?? "";
  const guesserId = parts[3] ?? "";
  const guesserName = parts[4] ?? "";
  const winnerId = parts[5] ?? "";
  if (!cardId || !drawerId || !winnerId) return null;
  return {
    cardId,
    round,
    drawerId,
    guesserId,
    guesserName,
    winnerId,
    word: parts.slice(6).join(":"),
  };
}

/** Random word for a new round, avoiding an immediate repeat. */
export function pickWord(exclude?: string | null): string {
  const pool = exclude ? DRAW_WORDS.filter((w) => w !== exclude) : DRAW_WORDS;
  const list = pool.length ? pool : DRAW_WORDS;
  return list[Math.floor(Math.random() * list.length)] ?? "cat";
}

/** Case/space/punctuation-insensitive form, so "Ice-Cream" matches "ice cream". */
export function normalizeGuess(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export type DngRound = {
  round: number;
  drawerId: string;
  guesserId: string;
  guesserName: string;
  winnerId: string;
  word: string;
  at: number;
};

export type DngView = {
  /** Finished rounds in order (deduped by round number). */
  rounds: DngRound[];
  drawerId: string;
  drawerName: string;
  /** The opponent — the latest round's guesser, when anyone guessed. */
  guesserId: string | null;
  guesserName: string | null;
  drawerWins: number;
  guesserWins: number;
};

/**
 * Rebuilds a game's history purely from the message list. Duplicate result
 * messages for the same round (two devices racing) collapse to one, so the
 * score can never double-count.
 */
export function deriveDrawGuess(card: DngMessage, all: readonly DngMessage[]): DngView {
  const byRound = new Map<number, DngRound>();
  for (const m of all) {
    const parsed = parseDngResult(m.text);
    if (!parsed || parsed.cardId !== card.id) continue;
    if (byRound.has(parsed.round)) continue;
    byRound.set(parsed.round, {
      round: parsed.round,
      drawerId: parsed.drawerId,
      guesserId: parsed.guesserId,
      guesserName: parsed.guesserName,
      winnerId: parsed.winnerId,
      word: parsed.word,
      at: m.createdAt,
    });
  }
  const rounds = [...byRound.values()].sort((a, b) => a.round - b.round);
  const drawerId = card.authorId;
  const drawerName = card.authorName || "Opponent";
  const latest = rounds.at(-1);
  const guesserId = latest?.guesserId || null;
  const guesserName = latest?.guesserName || null;
  let drawerWins = 0;
  let guesserWins = 0;
  for (const r of rounds) {
    if (r.winnerId === drawerId) drawerWins += 1;
    else guesserWins += 1;
  }
  return { rounds, drawerId, drawerName, guesserId, guesserName, drawerWins, guesserWins };
}

/** Highest round already played on this card (0 when none). */
export function lastDrawGuessRound(card: DngMessage, all: readonly DngMessage[]): number {
  let max = 0;
  for (const m of all) {
    const parsed = parseDngResult(m.text);
    if (parsed && parsed.cardId === card.id && parsed.round > max) max = parsed.round;
  }
  return max;
}
