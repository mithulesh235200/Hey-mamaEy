/**
 * Does `text` contain an "@Name" mention of `name`? Case-insensitive, and the
 * name must end at whitespace, punctuation or end-of-text — so "@Mary" never
 * matches inside "@Maryland".
 */
export function textMentions(text: string | null | undefined, name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || !text) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`@${escaped}(?=\\s|[.,!?;:)]|$)`, "i").test(text);
}

/**
 * Does `text` contain the "@everyone" / "@all" broadcast mention? Same
 * boundary rule as textMentions, so "@everyoneelse" never matches. Callers
 * decide where it counts (group rooms only — a 1:1 has no group to ping).
 */
export function textMentionsEveryone(text: string | null | undefined): boolean {
  if (!text) return false;
  return /@(everyone|all)(?=\s|[.,!?;:)]|$)/i.test(text);
}
