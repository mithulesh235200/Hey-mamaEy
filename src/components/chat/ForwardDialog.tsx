import { Hash, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { forwardMessage, type Message, type Space } from "@/lib/heymama";
import { chatTitleFor, useContacts } from "@/lib/contacts";

export function ForwardDialog({
  messages,
  spaces,
  onClose,
}: {
  /** One message (⋯ → Forward) or a whole bulk selection. */
  messages: Message[] | null;
  spaces: Space[];
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const contacts = useContacts();

  // Escape closes the dialog — the only modal in the app that lacked it.
  useEffect(() => {
    if (!messages) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [messages, onClose]);

  if (!messages || messages.length === 0) return null;

  // Locked / still-encrypted messages have nothing forwardable in them —
  // skip them rather than failing the whole batch.
  const forwardable = messages.filter((m) => !(m.locked || m.text?.startsWith("__enc1__.")));
  const skipped = messages.length - forwardable.length;
  const plural = messages.length === 1 ? "message" : "messages";

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">
            {messages.length > 1 ? `Forward ${messages.length} ${plural}` : "Forward to Space"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>
        <div className="thin-scroll max-h-80 overflow-y-auto p-2">
          {spaces.length === 0 && (
            <p className="p-6 text-center text-xs text-muted-foreground">
              Join or create a Space first.
            </p>
          )}
          {skipped > 0 && (
            <p className="px-4 pb-1 pt-2 text-center text-[11px] text-muted-foreground">
              {skipped === messages.length
                ? "The selected message(s) are encrypted/locked and can't be forwarded until unlocked."
                : `${skipped} of ${messages.length} ${plural} are encrypted/locked and will be skipped.`}
            </p>
          )}
          {spaces
            // Hide a Space only when EVERY selected message already lives there.
            .filter((s) => messages.some((m) => m.spaceId !== s.id))
            .map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={forwardable.length === 0 || busyId !== null}
                onClick={async () => {
                  if (busyId !== null) return;
                  setBusyId(s.id);
                  try {
                    const results = await Promise.all(
                      forwardable.map((m) => forwardMessage(m, s.id)),
                    );
                    const sent = results.filter(Boolean).length;
                    if (sent > 0) {
                      toast.success(
                        `Forwarded ${sent} ${sent === 1 ? "message" : "messages"} to ${chatTitleFor(s, contacts)}`,
                      );
                      onClose();
                    } else {
                      toast.error("Couldn't forward these messages — check your connection");
                    }
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-secondary"
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Hash className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {chatTitleFor(s, contacts)}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">{s.code}</span>
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
