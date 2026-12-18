import { useEffect, useState } from "react";
import { CheckCheck, Clock, FileText, X } from "lucide-react";
import { fetchMessageReadBy, type Message } from "@/lib/heymama";

type Reader = { readerId: string; readAt: number };

type MessageInfoDialogProps = {
  message: Message;
  spaceCode: string;
  /** reader id → display name (ChatPanel's memberNamesById, speakers + presence). */
  namesById: Map<string, string>;
  onClose: () => void;
};

/** "10:32" today, otherwise "Dec 3, 10:32". */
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

function previewText(message: Message): string {
  if (message.text) return message.text;
  if (message.fileName) {
    const kind = message.kind === "image" ? "Photo" : message.kind === "video" ? "Video" : "File";
    return `${kind}: ${message.fileName}`;
  }
  return message.kind === "location" ? "📍 Location shared" : `Shared ${message.kind}`;
}

/**
 * WhatsApp-style "Message info": when your message was sent and exactly
 * who has read it, with a timestamp per reader. Polls the read_by RPC
 * every 3s while open so late readers pop in live; Escape or a tap on the
 * backdrop closes it.
 */
export function MessageInfoDialog({
  message,
  spaceCode,
  namesById,
  onClose,
}: MessageInfoDialogProps) {
  const [readers, setReaders] = useState<Reader[]>([]);
  // Gap B: distinguish "the load failed" from a real "no readers yet".
  const [failed, setFailed] = useState(false);
  // Bumping this re-runs the load effect (and its poll timer).
  const [reloadKey, setReloadKey] = useState(0);
  const retry = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void fetchMessageReadBy(spaceCode, message.id).then((rows) => {
        if (!alive) return;
        if (rows === null) {
          // Keep any readers an earlier poll did load; only flag the error
          // when we have nothing real to show.
          setFailed(true);
          return;
        }
        setFailed(false);
        setReaders(rows);
      });
    };
    load();
    const id = window.setInterval(load, 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [spaceCode, message.id, reloadKey]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Message info"
        className="flex max-h-[85vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CheckCheck className="size-4 text-primary" aria-hidden="true" /> Message info
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message info"
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* What was sent, and when — the first of the two timestamps. */}
        <div className="border-b border-border bg-background/40 px-4 py-3">
          <p className="line-clamp-3 text-xs leading-relaxed text-foreground">
            {previewText(message)}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            Sent {formatStamp(message.createdAt)}
          </p>
        </div>

        <div className="thin-scroll overflow-y-auto px-4 py-3">
          {failed && readers.length === 0 ? (
            /* Gap B: an outage must say so — never "Not read yet". */
            <>
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-destructive">
                Couldn't load readers
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                The connection dropped, so we don't know who has read this message yet.
              </p>
              <button
                type="button"
                onClick={retry}
                className="mt-3 w-full rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-secondary/70"
              >
                Try again
              </button>
            </>
          ) : (
            <>
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                {readers.length === 0 ? "Not read yet" : `Read by ${readers.length}`}
              </p>
              {readers.length === 0 && (
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  No one has read this message yet — this list updates on its own.
                </p>
              )}
              <ul className="mt-2 space-y-0.5">
                {readers.map((reader) => {
                  const name = namesById.get(reader.readerId) || "Member";
                  return (
                    <li
                      key={reader.readerId}
                      className="flex items-center gap-3 rounded-xl px-1 py-1.5"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                      >
                        {name.trim().charAt(0).toUpperCase() || "?"}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                        {name}
                      </span>
                      <span className="shrink-0 text-[0.6875rem] text-muted-foreground">
                        {formatStamp(reader.readAt)}
                      </span>
                      <CheckCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    </li>
                  );
                })}
              </ul>
              {failed && (
                /* A mid-session blip: the old names stay (they were real),
                   but we admit they may be stale and offer a refresh. */
                <p className="mt-2 text-center text-[0.6875rem] text-muted-foreground">
                  Couldn't refresh —{" "}
                  <button
                    type="button"
                    onClick={retry}
                    className="font-semibold text-primary underline-offset-2 hover:underline"
                  >
                    try again
                  </button>
                </p>
              )}
              {readers.length === 0 && !failed && (
                <p
                  aria-hidden="true"
                  className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-3 text-[0.6875rem] text-muted-foreground"
                >
                  <FileText className="size-3.5" /> Waiting for readers…
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
