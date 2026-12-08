import { Hash, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { forwardMessage, type Message, type Space } from "@/lib/heymama";
import { chatTitleFor, useContacts } from "@/lib/contacts";

export function ForwardDialog({
  message,
  spaces,
  onClose,
}: {
  message: Message | null;
  spaces: Space[];
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const contacts = useContacts();

  // Escape closes the dialog — the only modal in the app that lacked it.
  useEffect(() => {
    if (!message) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [message, onClose]);

  if (!message) return null;
  const forwardable = !(message.locked || message.text?.startsWith("__enc1__."));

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
          <h2 className="text-sm font-semibold">Forward to Space</h2>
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
          {!forwardable && (
            <p className="px-4 pb-1 pt-2 text-center text-[11px] text-muted-foreground">
              This message is encrypted/locked and can't be forwarded until unlocked.
            </p>
          )}
          {spaces
            .filter((s) => s.id !== message.spaceId)
            .map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={!forwardable || busyId !== null}
                onClick={async () => {
                  if (busyId !== null) return;
                  setBusyId(s.id);
                  try {
                    const sent = await forwardMessage(message, s.id);
                    if (sent) {
                      toast.success(`Forwarded to ${chatTitleFor(s, contacts)}`);
                      onClose();
                    } else {
                      toast.error(
                        !forwardable
                          ? "Locked message — unlock the Space first"
                          : "Couldn't forward this message — check your connection",
                      );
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
