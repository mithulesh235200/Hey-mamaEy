import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCheck, Clock, Megaphone, Send, X } from "lucide-react";
import { toast } from "sonner";
import { fetchMessageReadBy, sendMessage, type Space } from "@/lib/heymama";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import type { BroadcastRecord } from "@/lib/broadcastLists";

type Reader = { readerId: string; readAt: number };

type Props = {
  record: BroadcastRecord;
  spaces: Space[];
  onClose: () => void;
};

/** A target we can actually ask about: a chat that still exists. */
type Target = { spaceId: string; messageId: string; code: string };

/** "10:32" today, otherwise "Dec 3, 10:32" — same stamp as Message Info. */
function formatStamp(ts: number): string {
  const date = new Date(ts);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

/**
 * Broadcast info — the screen WhatsApp deliberately doesn't have. For every
 * chat a broadcast went out to: have they OPENED it yet, and exactly when.
 *
 * It reuses the read-receipt RPC Message Info already uses (so there is no
 * new database work), polls only the chats still waiting, and slows itself
 * down when a big list keeps it busy. The "Send again" button re-sends the
 * original text to those waiting chats only — ordinary messages, exactly
 * like the first fan-out.
 */
export function BroadcastInfoDialog({ record, spaces, onClose }: Props) {
  const contacts = useContacts();
  const [reads, setReads] = useState<Record<string, Reader[]>>({});
  const [resending, setResending] = useState(false);

  // Latest receipts for the poller without restarting its timer each tick.
  const readsRef = useRef<Record<string, Reader[]>>({});
  useEffect(() => {
    readsRef.current = reads;
  }, [reads]);

  const byId = useMemo(() => new Map(spaces.map((s) => [s.id, s])), [spaces]);

  const targets = useMemo<Target[]>(() => {
    const out: Target[] = [];
    for (const delivery of record.deliveries) {
      const code = byId.get(delivery.spaceId)?.code;
      if (code) out.push({ spaceId: delivery.spaceId, messageId: delivery.messageId, code });
    }
    return out;
  }, [record, byId]);

  useEffect(() => {
    if (targets.length === 0) return;
    let alive = true;
    let timer = 0;

    const load = async (): Promise<number> => {
      // Once a chat has read it, its answer can never change — only the
      // waiting ones are worth asking about.
      const pending = targets.filter((t) => (readsRef.current[t.spaceId] ?? []).length === 0);
      if (pending.length === 0) return 0;
      const got = await Promise.all(
        pending.map(
          async (t) => [t.spaceId, await fetchMessageReadBy(t.code, t.messageId)] as const,
        ),
      );
      if (!alive) return pending.length;
      setReads((prev) => {
        const next = { ...prev };
        // null = that load failed — leave it pending so the loop retries.
        for (const [spaceId, rows] of got) {
          if (rows && rows.length > 0) next[spaceId] = rows;
        }
        return next;
      });
      return pending.length;
    };

    // A short tick for the usual small list; a long list gets a longer gap
    // so 200 recipients can never turn into a request storm.
    const loop = async () => {
      const asked = await load();
      if (!alive) return;
      timer = window.setTimeout(() => void loop(), asked > 40 ? 9000 : 4000);
    };
    void loop();

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [targets]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const rows = record.deliveries.map((delivery) => {
    const space = byId.get(delivery.spaceId) ?? null;
    return {
      spaceId: delivery.spaceId,
      space,
      title: space ? chatTitleFor(space, contacts) : "Deleted chat",
      readers: reads[delivery.spaceId] ?? [],
    };
  });
  const waiting = rows.filter((r) => r.space && r.readers.length === 0);
  const readCount = rows.filter((r) => r.readers.length > 0).length;

  const resend = async () => {
    if (resending || waiting.length === 0) return;
    setResending(true);
    let sent = 0;
    for (const row of waiting) {
      // One ordinary send per room — same fan-out as the original broadcast.
      const ok = await sendMessage({ spaceId: row.spaceId, kind: "text", text: record.text });
      if (ok) sent += 1;
    }
    setResending(false);
    if (sent > 0) {
      toast.success(`Sent again to ${sent} chat${sent === 1 ? "" : "s"}`, {
        description: "Only the ones that hadn't read it.",
      });
    } else {
      toast.error("Couldn't send again", {
        description: "Those chats may be locked, read-only, or you're offline.",
      });
    }
  };

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Broadcast info"
        className="flex max-h-[85vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Megaphone className="size-4 text-primary" aria-hidden="true" /> Broadcast info
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close broadcast info"
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* What went out, when, and to how many chats. */}
        <div className="border-b border-border bg-background/40 px-4 py-3">
          <p className="line-clamp-3 text-xs leading-relaxed text-foreground">{record.text}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              Sent {formatStamp(record.sentAt)}
            </span>
            <span>·</span>
            <span>
              {rows.length} chat{rows.length === 1 ? "" : "s"}
            </span>
            <span>·</span>
            <span className="font-semibold text-primary">
              ✅ {readCount} read · ⏱ {waiting.length} waiting
            </span>
          </p>
        </div>

        <div className="thin-scroll overflow-y-auto px-4 py-3">
          <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
            {waiting.length === 0 ? "Everyone has read it" : "Waiting to be read"}
          </p>
          <ul className="mt-2 space-y-0.5">
            {rows.map((row) => {
              const first = row.readers[0];
              return (
                <li key={row.spaceId} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                  >
                    {row.title.trim().charAt(0).toUpperCase() || "?"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-foreground">
                      {row.title}
                    </span>
                    {!row.space && (
                      <span className="block text-[0.625rem] text-muted-foreground">
                        This chat no longer exists
                      </span>
                    )}
                  </span>
                  {first ? (
                    <>
                      <span
                        title={`Read by ${row.readers.length}`}
                        className="shrink-0 text-[0.6875rem] text-muted-foreground"
                      >
                        {formatStamp(first.readAt)}
                      </span>
                      <CheckCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    </>
                  ) : (
                    <span className="shrink-0 text-[0.6875rem] text-muted-foreground">
                      {row.space ? "waiting…" : "—"}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length === 0 && (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Nothing was recorded for this broadcast.
            </p>
          )}
        </div>

        <div className="space-y-2 border-t border-border p-3">
          <button
            type="button"
            onClick={() => void resend()}
            disabled={resending || waiting.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-transform hover:scale-[1.01] disabled:opacity-50"
          >
            <Send className="size-4" aria-hidden="true" />
            {resending
              ? "Sending…"
              : waiting.length === 0
                ? "Everyone has read it 🎉"
                : `Send again to ${waiting.length} unread chat${waiting.length === 1 ? "" : "s"}`}
          </button>
          <p className="text-[0.625rem] leading-relaxed text-muted-foreground">
            Receipts are kept for 7 days. Anyone who hides their read receipts always shows as
            waiting.
          </p>
        </div>
      </div>
    </div>
  );
}
