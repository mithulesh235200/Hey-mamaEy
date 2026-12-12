// Fun commands: typing "/roll", "/coin" or "/pick a b c" in the composer
// turns the outgoing message into a result chip — the same hidden-marker
// mechanism as call logs, so every device renders the identical roll.

/** Prefix of a fun-result message: `__fun__:<urlencoded JSON>`. */
export const FUN_PREFIX = "__fun__:";

export type FunResult =
  | { kind: "roll"; sides: number; value: number }
  | { kind: "coin"; value: "heads" | "tails" }
  | { kind: "pick"; chosen: string; options: string[] };

/** Suggestions shown in the "/..." popup next to your quick replies. */
export type FunCommandSuggestion = {
  id: string;
  /** What follows the "/" and what the suggestion filters on. */
  shortcut: string;
  /** Dropped into the composer when tapped (ready to send, or with a trailing space to fill in). */
  insert: string;
  /** Popup description. */
  hint: string;
};

export const FUN_COMMAND_SUGGESTIONS: FunCommandSuggestion[] = [
  { id: "fun-roll", shortcut: "roll", insert: "/roll", hint: "🎲 Roll a dice — try /roll 20" },
  { id: "fun-coin", shortcut: "coin", insert: "/coin", hint: "🪙 Heads or tails" },
  { id: "fun-pick", shortcut: "pick", insert: "/pick", hint: "🎯 Pick one — /pick cat dog bird" },
];

function die(sides: number): number {
  return 1 + Math.floor(Math.random() * sides);
}

/**
 * Parse a typed command into its result, or null when the text isn't a
 * valid command — the caller then sends the literal text as-is, so a typo
 * ("/pick" alone) or an ordinary message starting with "/" goes out
 * unchanged instead of being eaten.
 */
export function parseFunCommandInput(input: string): FunResult | null {
  const match = /^\/([a-z]+)\b\s*([\s\S]*)$/i.exec(input.trim());
  if (!match) return null;
  const cmd = (match[1] ?? "").toLowerCase();
  const rest = (match[2] ?? "").trim();

  if (cmd === "roll") {
    if (!rest) return { kind: "roll", sides: 6, value: die(6) };
    if (!/^\d{1,4}$/.test(rest)) return null;
    const sides = Number(rest);
    if (sides < 2 || sides > 1000) return null;
    return { kind: "roll", sides, value: die(sides) };
  }
  if (cmd === "coin") {
    if (rest) return null;
    return { kind: "coin", value: Math.random() < 0.5 ? "heads" : "tails" };
  }
  if (cmd === "pick") {
    const options = rest.split(/\s+/).filter(Boolean).slice(0, 20);
    if (options.length < 2) return null;
    const chosen = options[Math.floor(Math.random() * options.length)];
    return chosen ? { kind: "pick", chosen, options } : null;
  }
  return null;
}

/** Encode a result as the outgoing message body. */
export function encodeFunResult(result: FunResult): string {
  return FUN_PREFIX + encodeURIComponent(JSON.stringify(result));
}

/** Parse a fun-result marker, or null when the text isn't one. */
export function parseFunResult(text: string | null | undefined): FunResult | null {
  if (!text?.startsWith(FUN_PREFIX)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(decodeURIComponent(text.slice(FUN_PREFIX.length)));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (value["kind"] === "roll") {
    const sides = value["sides"];
    const result = value["value"];
    if (
      typeof sides === "number" &&
      Number.isInteger(sides) &&
      sides >= 2 &&
      sides <= 1000 &&
      typeof result === "number" &&
      Number.isInteger(result) &&
      result >= 1 &&
      result <= sides
    ) {
      return { kind: "roll", sides, value: result };
    }
    return null;
  }
  if (value["kind"] === "coin") {
    return value["value"] === "heads" || value["value"] === "tails"
      ? { kind: "coin", value: value["value"] }
      : null;
  }
  if (value["kind"] === "pick") {
    const chosen = value["chosen"];
    const options = value["options"];
    if (
      typeof chosen === "string" &&
      chosen.length > 0 &&
      Array.isArray(options) &&
      options.length >= 2 &&
      options.every((o) => typeof o === "string")
    ) {
      return { kind: "pick", chosen, options: options as string[] };
    }
    return null;
  }
  return null;
}

/** Human label for the chip and the chat export. */
export function formatFunResult(result: FunResult): string {
  switch (result.kind) {
    case "roll":
      return `🎲 ${result.value}${result.sides === 6 ? "" : ` (d${result.sides})`}`;
    case "coin":
      return `🪙 ${result.value === "heads" ? "Heads" : "Tails"}`;
    case "pick":
      return `🎯 ${result.chosen}`;
  }
}
