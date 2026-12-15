// In-chat Tic-tac-toe: the game card is a plain text message with a marker
// header (the way polls are), and every join/move is a separate HIDDEN
// message keyed by the card's id (the way poll votes are). The normal
// message sync carries the whole game — zero server changes.
//
// Everything is derived on render from the message list, so state survives
// reloads, offline queues and multi-device exactly like polls do.
//
// Word battle rides on the same rails: `isGameControl` and
// `gamePreviewLabel` below also cover its hidden guesses, so every filter
// (unread, export, search, previews) treats both games the same way.

import { isWordControl, readWordBattle } from "./wordBattle";

/** Join message: `__game_join__:<cardId>`. */
export const GAME_JOIN_PREFIX = "__game_join__:";
/** Move message: `__game_move__:<cardId>:<cell 0-8>`. */
export const GAME_MOVE_PREFIX = "__game_move__:";

/** Card header line: `🎮 **GAME: Tic-tac-toe**` — readable in exports/search. */
const GAME_HEADER_RE = /^🎮\s*\*\*GAME:\s*(.*?)\*\*$/;

const WIN_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/**
 * Structural view of a message. Deliberately NOT imported from heymama:
 * heymama imports THIS module for the unread filter, and a cycle would be
 * nasty to untangle. `Message` satisfies it structurally.
 */
type GameMessage = {
  id: string;
  authorId: string;
  authorName?: string;
  text?: string;
  createdAt: number;
};

/** The text of a fresh game card. */
export function gameCardText(): string {
  return "🎮 **GAME: Tic-tac-toe**";
}

/** Parses a game card header, or null when the text isn't a game. */
export function readGame(text: string | null | undefined): { title: string } | null {
  if (!text) return null;
  const match = text.match(GAME_HEADER_RE);
  if (!match || !match[1]) return null;
  const title = match[1].trim();
  return { title: title || "Tic-tac-toe" };
}

/** True for the hidden messages that drive the in-chat games (tic-tac-toe joins/moves, Word battle guesses). */
export function isGameControl(text: string | null | undefined): boolean {
  if (!text) return false;
  return (
    text.startsWith(GAME_JOIN_PREFIX) || text.startsWith(GAME_MOVE_PREFIX) || isWordControl(text)
  );
}

/** Chat-list preview: cards AND their hidden control messages read alike. */
export function gamePreviewLabel(text: string | null | undefined): string | null {
  const card = readGame(text);
  if (card) return `🎮 ${card.title}`;
  if (readWordBattle(text) || isWordControl(text)) return "🔤 Word battle";
  if (isGameControl(text)) return "🎮 Tic-tac-toe";
  return null;
}

/** Body of the hidden "I joined" message for a card. */
export function joinMessageText(cardId: string): string {
  return `${GAME_JOIN_PREFIX}${cardId}`;
}

/** Body of the hidden "I played cell N" message for a card. */
export function moveMessageText(cardId: string, cell: number): string {
  return `${GAME_MOVE_PREFIX}${cardId}:${cell}`;
}

export type DerivedGame = {
  creator: string;
  creatorName: string;
  /** First opponent to join — everyone else is a spectator. */
  joiner: string | null;
  joinerName: string | null;
  /** Opponent present — play can begin. */
  started: boolean;
  /** 9 cells: authorId of the mark, or null when empty. */
  board: (string | null)[];
  /** Whose move it is now (null while waiting or after the game ends). */
  turn: string | null;
  winner: string | null;
  /** The three winning cell indexes, for the highlight. */
  winLine: number[] | null;
  draw: boolean;
  over: boolean;
  /** Moves actually applied to the board. */
  moves: number;
};

/**
 * Rebuilds a game purely from the message list: joins give the opponent,
 * moves fill the board. Moves apply in message order with turn enforcement
 * by per-player counts (not wall-clock), so devices agree even under clock
 * skew; illegal moves (taken cell, out of turn, non-player) are dropped
 * identically everywhere.
 */
export function deriveGame(card: GameMessage, all: readonly GameMessage[]): DerivedGame {
  const creator = card.authorId;
  const creatorName = card.authorName || "Opponent";
  let joiner: string | null = null;
  let joinerName: string | null = null;
  const moves: { authorId: string; cell: number; at: number; id: string }[] = [];

  for (const m of all) {
    const text = m.text;
    if (!text || m.id === card.id) continue;
    if (text.startsWith(GAME_JOIN_PREFIX)) {
      if (text.slice(GAME_JOIN_PREFIX.length) !== card.id) continue;
      // Only the first non-creator joiner becomes the opponent.
      if (m.authorId === creator || joiner) continue;
      joiner = m.authorId;
      joinerName = m.authorName || "Opponent";
      continue;
    }
    if (!text.startsWith(GAME_MOVE_PREFIX)) continue;
    const rest = text.slice(GAME_MOVE_PREFIX.length);
    const sep = rest.lastIndexOf(":");
    if (sep < 0 || rest.slice(0, sep) !== card.id) continue;
    const cell = Number(rest.slice(sep + 1));
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) continue;
    moves.push({ authorId: m.authorId, cell, at: m.createdAt, id: m.id });
  }

  // Same order on every device: server timestamps, id as the tiebreak.
  moves.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const board: (string | null)[] = Array(9).fill(null);
  let countCreator = 0;
  let countJoiner = 0;
  let winner: string | null = null;
  let winLine: number[] | null = null;

  if (joiner) {
    for (const move of moves) {
      if (board[move.cell]) continue;
      let applied = false;
      // Creator moves when the counts are level; the joiner answers when
      // the creator is exactly one ahead. Count-based = skew-proof.
      if (move.authorId === creator && countCreator === countJoiner) {
        board[move.cell] = creator;
        countCreator += 1;
        applied = true;
      } else if (move.authorId === joiner && countJoiner + 1 === countCreator) {
        board[move.cell] = joiner;
        countJoiner += 1;
        applied = true;
      }
      if (!applied) continue;
      for (const line of WIN_LINES) {
        const [a, b, c] = line;
        if (
          board[a] === move.authorId &&
          board[b] === move.authorId &&
          board[c] === move.authorId
        ) {
          winner = move.authorId;
          winLine = [a, b, c];
          break;
        }
      }
      if (winner) break;
    }
  }

  const movesApplied = countCreator + countJoiner;
  const over = winner !== null || movesApplied >= 9;
  const draw = over && winner === null;
  const turn = !joiner || over ? null : countCreator === countJoiner ? creator : joiner;

  return {
    creator,
    creatorName,
    joiner,
    joinerName,
    started: joiner !== null,
    board,
    turn,
    winner,
    winLine,
    draw,
    over,
    moves: movesApplied,
  };
}

/**
 * Running score for THIS card's pair across every finished game they played
 * in the chat (current game included): [creatorWins, joinerWins], or null
 * until an opponent has joined.
 */
export function gameScore(card: GameMessage, all: readonly GameMessage[]): [number, number] | null {
  const mine = deriveGame(card, all);
  if (!mine.joiner) return null;
  const pair = new Set([card.authorId, mine.joiner]);
  let creatorWins = 0;
  let joinerWins = 0;
  for (const m of all) {
    if (m.id === card.id || !readGame(m.text)) continue;
    const other = deriveGame(m, all);
    if (!other.joiner) continue;
    // Only games between the SAME unordered pair of players count.
    if (!pair.has(m.authorId) || !pair.has(other.joiner) || m.authorId === other.joiner) {
      continue;
    }
    if (other.winner === card.authorId) creatorWins += 1;
    else if (other.winner === mine.joiner) joinerWins += 1;
  }
  if (mine.winner === card.authorId) creatorWins += 1;
  else if (mine.winner === mine.joiner) joinerWins += 1;
  return [creatorWins, joinerWins];
}
