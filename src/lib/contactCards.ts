// Contact cards: sharing a friend's (or your own) identity into a chat as a
// hidden-marker text message — the same mechanism as call logs and poll
// votes. Every device renders it as a tappable card whose button runs the
// normal add-friend flow (addContact → openDirectChat → dm-request push).

/** Prefix of a contact-card message: `__contact_card__:<userId>:<encName>`. */
export const CONTACT_CARD_PREFIX = "__contact_card__:";

export type ContactCard = {
  /** Identity code of the person being shared — the card's button adds THEM. */
  userId: string;
  /** Display name at sharing time; receivers prefer their local nickname. */
  name: string;
};

/**
 * Build the message body for a card. The name is URL-encoded so it can
 * never contain the `:` separator, a newline, or the marker itself.
 */
export function encodeContactCard(card: ContactCard): string {
  const id = (card.userId ?? "").trim();
  const name = (card.name ?? "").trim().slice(0, 60) || "A friend";
  return `${CONTACT_CARD_PREFIX}${id}:${encodeURIComponent(name)}`;
}

/** Parse a contact-card marker, or null when the text isn't one. */
export function parseContactCard(text: string | null | undefined): ContactCard | null {
  if (!text?.startsWith(CONTACT_CARD_PREFIX)) return null;
  const rest = text.slice(CONTACT_CARD_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0) return null;
  const userId = rest.slice(0, sep).trim();
  if (!userId) return null;
  const rawName = rest.slice(sep + 1);
  let name: string;
  try {
    name = decodeURIComponent(rawName);
  } catch {
    name = rawName;
  }
  return { userId, name: name.trim() || "A friend" };
}
