// An "event" rides on the poll machinery: a marker line flags it and its
// options are fixed RSVP tokens instead of creator-typed text. Tokens are
// stored untranslated so every language renders its own label at read time.

import { t } from "@/lib/i18n";

/** The three RSVP options an event ships with, in display order. */
export const EVENT_RSVP_OPTIONS = ["event:going", "event:maybe", "event:cant"] as const;

/**
 * Label for any poll option: RSVP tokens translate through the app dict,
 * ordinary options are the creator's own text and render exactly as typed.
 */
export function pollOptionLabel(option: string): string {
  if (option === "event:going") return t("rsvp.going");
  if (option === "event:maybe") return t("rsvp.maybe");
  if (option === "event:cant") return t("rsvp.cant");
  return option;
}
