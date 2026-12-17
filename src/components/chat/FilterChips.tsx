// WhatsApp-style filter chips for the chat list (All / Unread / Photos /
// Links), shared by the desktop Sidebar and the mobile home.
import { CHAT_FILTERS, type ChatFilterId } from "@/lib/chatFilters";
import { t } from "@/lib/i18n";

type FilterChipsProps = {
  value: ChatFilterId;
  onChange: (filter: ChatFilterId) => void;
  /** Per-filter match counts; shown as a badge when > 0. */
  counts?: Record<ChatFilterId, number>;
  className?: string;
};

export function FilterChips({ value, onChange, counts, className = "" }: FilterChipsProps) {
  return (
    <div
      role="group"
      aria-label="Filter chats"
      className={`thin-scroll flex gap-1.5 overflow-x-auto ${className}`}
    >
      {CHAT_FILTERS.map((filter) => {
        const active = value === filter.id;
        const count = counts?.[filter.id] ?? 0;
        return (
          <button
            key={filter.id}
            type="button"
            onClick={() => onChange(filter.id)}
            aria-pressed={active}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[0.6875rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              active
                ? "border-primary/60 bg-primary/15 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(`f.${filter.id}`)}
            {count > 0 && (
              <span
                className={`rounded-full px-1.5 py-px text-[0.5625rem] font-bold tabular-nums ${
                  active ? "bg-primary/25 text-primary" : "bg-secondary text-muted-foreground"
                }`}
              >
                {count > 99 ? "99+" : count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
