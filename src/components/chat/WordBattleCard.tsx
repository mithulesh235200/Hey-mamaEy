import { useState, type FormEvent } from "react";
import { type Message } from "@/lib/heymama";
import { deriveWordBattle, MAX_TRIES, WORD_LENGTH, type Tile } from "@/lib/wordBattle";

const TILE_CLASS: Record<Tile, string> = {
  correct: "border-emerald-500 bg-emerald-500 text-white",
  present: "border-amber-400 bg-amber-400 text-white",
  absent: "border-muted bg-muted text-muted-foreground",
};

/**
 * The live Word battle card: everyone's tile rows in one place, a guess
 * box for viewers who still have tries left, and the answer revealed only
 * to players who finished. All state derives from the hidden guess
 * messages in `allMessages` — no stores, no server round-trips.
 */
export function WordBattleCard({
  card,
  allMessages,
  currentUserId,
  onGuess,
  disabled = false,
}: {
  card: Message;
  allMessages: Message[];
  currentUserId?: string | undefined;
  /** Sends the hidden guess message. Absent in previews without actions. */
  onGuess?: ((card: Message, guess: string) => void) | undefined;
  /** Select mode / read-only: no guessing. */
  disabled?: boolean | undefined;
}) {
  const view = deriveWordBattle(card, allMessages);
  const mine = currentUserId ? view.players.find((p) => p.id === currentUserId) : undefined;
  // Solved or out of tries → done (and the answer unlocks for YOU only).
  const finished = Boolean(mine && (mine.solved || mine.out));
  const canPlay = Boolean(onGuess) && !disabled && !finished;

  const [draft, setDraft] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const guess = draft.trim().toLowerCase();
    if (!onGuess || guess.length !== WORD_LENGTH) return;
    setDraft(""); // clears the box → a second tap can't double-guess
    onGuess(card, guess);
  };

  const nameOf = (id: string, name: string) => (id === currentUserId ? "You" : name);

  return (
    <div className="min-w-0 max-w-full space-y-2 break-words">
      <p className="text-sm font-semibold">
        🔤 Word battle <span className="font-normal opacity-70">· {view.dayLabel}</span>
      </p>
      <p className="text-[0.6875rem] font-medium opacity-70">
        {WORD_LENGTH} letters · {MAX_TRIES} tries · everyone gets the same word
      </p>

      {view.players.length === 0 && (
        <p className="text-[0.6875rem] font-medium opacity-70">No guesses yet — be the first!</p>
      )}

      {view.champion && (
        <p className="text-[0.6875rem] font-semibold text-emerald-500">
          🏆 {nameOf(view.champion.id, view.champion.name)} solved it in {view.champion.tries}{" "}
          {view.champion.tries === 1 ? "try" : "tries"}
        </p>
      )}
      {!view.champion && view.players.length > 0 && (
        <p className="text-[0.6875rem] font-medium opacity-70">
          No one has solved it yet — keep going!
        </p>
      )}

      {view.players.map((player) => (
        <div key={player.id} className="space-y-1">
          <div className="flex items-center gap-1.5 text-[0.6875rem] font-semibold">
            <span>{nameOf(player.id, player.name)}</span>
            <span className={player.solved ? "text-emerald-500" : "opacity-60"}>
              {player.solved
                ? `✅ ${player.tries}/${MAX_TRIES}`
                : `${player.guesses.length}/${MAX_TRIES}`}
            </span>
          </div>
          {player.guesses.map((guess) => (
            <div key={guess.id} className="flex gap-1">
              {guess.tiles.map((tile, index) => (
                <span
                  key={index}
                  className={`flex size-6 items-center justify-center rounded border text-[0.625rem] font-bold uppercase ${TILE_CLASS[tile]}`}
                >
                  {guess.word.charAt(index)}
                </span>
              ))}
            </div>
          ))}
        </div>
      ))}

      {finished && (
        <p className="text-[0.6875rem] font-semibold">
          Answer: <span className="text-emerald-500">{view.word.toUpperCase()}</span>
        </p>
      )}

      {canPlay && (
        <form onSubmit={submit} className="flex gap-1.5">
          <input
            value={draft}
            onChange={(event) =>
              setDraft(event.target.value.replace(/[^a-zA-Z]/g, "").slice(0, WORD_LENGTH))
            }
            aria-label="Your guess"
            placeholder="5-letter word"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={WORD_LENGTH}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold uppercase tracking-widest outline-none transition-colors focus:border-primary"
          />
          <button
            type="submit"
            disabled={draft.length !== WORD_LENGTH}
            className="rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
          >
            Guess
          </button>
        </form>
      )}

      {canPlay && mine && (
        <p className="text-[0.625rem] opacity-60">{MAX_TRIES - mine.guesses.length} tries left</p>
      )}
    </div>
  );
}
