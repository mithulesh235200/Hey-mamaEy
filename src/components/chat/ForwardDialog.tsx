import { Circle, CircleCheck, Hash, StickyNote, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { forwardMessage, sendMessage, type Message, type Space } from "@/lib/heymama";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import { useSelfSpaceId, openSelfSpace } from "@/lib/selfSpace";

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
  const [busy, setBusy] = useState(false);
  // WhatsApp-style multi-target forward: tick any number of chats, then one
  // button sends everything to all of them.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  // Gap H: optional comment sent as a normal message right before the
  // forwarded content — WhatsApp's "add a comment when forwarding".
  const [comment, setComment] = useState("");
  const contacts = useContacts();
  // Note to self always leads the forward list — "save this for later" is
  // the most common forward of all. Only when the space already exists;
  // the 📝 header button creates it on demand.
  const selfSpaceId = useSelfSpaceId();

  // Escape closes the dialog — the only modal in the app that lacked it.
  useEffect(() => {
    if (!messages) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Typing a comment: Escape clears the note instead of nuking the
      // whole dialog (losing a half-written comment is worse).
      if ((event.target as HTMLElement | null)?.tagName === "TEXTAREA") {
        setComment("");
        return;
      }
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [messages, onClose]);

  // A fresh open starts with no chats ticked (the dialog stays mounted
  // between opens — it just returns null).
  useEffect(() => {
    setSelectedIds(new Set());
    setComment("");
  }, [messages]);

  if (!messages || messages.length === 0) return null;

  // Locked / still-encrypted messages have nothing forwardable in them —
  // skip them rather than failing the whole batch.
  const forwardable = messages.filter((m) => !(m.locked || m.text?.startsWith("__enc1__.")));
  const skipped = messages.length - forwardable.length;
  const plural = messages.length === 1 ? "message" : "messages";

  const toggleSpace = (id: string) => {
    if (busy) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const targetCount = selectedIds.size;
  const targetLabel = `chat${targetCount === 1 ? "" : "s"}`;

  const handleForward = async () => {
    if (busy || targetCount === 0 || forwardable.length === 0) return;
    const targets = spaces.filter((s) => selectedIds.has(s.id));
    if (targets.length === 0) return;
    setBusy(true);
    try {
      let sent = 0;
      const note = comment.trim();
      // Sequential per chat so a big selection can't burst the network.
      for (const target of targets) {
        // Gap H: the comment rides ahead of the forwarded content, as its
        // own normal message (best-effort — a failed note never blocks
        // the forward itself).
        if (note) {
          await sendMessage({ spaceId: target.id, kind: "text", text: note }).catch(() => false);
        }
        const results = await Promise.all(forwardable.map((m) => forwardMessage(m, target.id)));
        sent += results.filter(Boolean).length;
      }
      if (sent > 0) {
        const titles = targets.map((s) => chatTitleFor(s, contacts));
        const shown = titles.slice(0, 2).join(", ");
        const dest = titles.length <= 2 ? shown : `${shown} and ${titles.length - 2} more`;
        toast.success(
          note
            ? `Sent your note and forwarded ${sent} ${plural} to ${dest}`
            : `Forwarded ${sent} ${plural} to ${dest}`,
        );
        onClose();
      } else {
        toast.error("Couldn't forward these messages — check your connection");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          messages.length > 1 ? `Forward ${messages.length} messages` : "Forward to Space"
        }
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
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
          {!selfSpaceId && (
            <button
              type="button"
              disabled={forwardable.length === 0 || busy}
              onClick={() => {
                // First forward ever: create the space, then tick it. The
                // list re-renders with the real row already selected.
                void openSelfSpace().then((id) => {
                  if (id) setSelectedIds((prev) => new Set(prev).add(id));
                  else
                    toast.error("Couldn't create Note to self", {
                      description: "Check your connection and try again.",
                    });
                });
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-secondary"
            >
              <span className="flex size-9 items-center justify-center rounded-full bg-primary/15 text-primary">
                <StickyNote className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">Note to self</span>
                <span className="font-mono text-[0.625rem] text-muted-foreground">
                  creates your private notes chat
                </span>
              </span>
              <Circle className="size-5 shrink-0 text-border" aria-hidden="true" />
            </button>
          )}
          {skipped > 0 && (
            <p className="px-4 pb-1 pt-2 text-center text-[0.6875rem] text-muted-foreground">
              {skipped === messages.length
                ? "The selected message(s) are encrypted/locked and can't be forwarded until unlocked."
                : `${skipped} of ${messages.length} ${plural} are encrypted/locked and will be skipped.`}
            </p>
          )}
          {[...spaces]
            // Note to self leads the list; everything else keeps its order.
            .sort((a, b) => (a.id === selfSpaceId ? -1 : b.id === selfSpaceId ? 1 : 0))
            // Hide a Space only when EVERY selected message already lives there.
            .filter((s) => messages.some((m) => m.spaceId !== s.id))
            .map((s) => {
              const selected = selectedIds.has(s.id);
              const isSelf = s.id === selfSpaceId;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={forwardable.length === 0 || busy}
                  aria-pressed={selected}
                  onClick={() => toggleSpace(s.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-secondary ${
                    selected ? "bg-primary/10 ring-1 ring-primary/40" : ""
                  }`}
                >
                  <span className="flex size-9 items-center justify-center rounded-full bg-primary/15 text-primary">
                    {isSelf ? <StickyNote className="size-4" /> : <Hash className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {isSelf ? "Note to self" : chatTitleFor(s, contacts)}
                    </span>
                    <span className="font-mono text-[0.625rem] text-muted-foreground">
                      {s.code}
                    </span>
                  </span>
                  {selected ? (
                    <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <Circle className="size-5 shrink-0 text-border" aria-hidden="true" />
                  )}
                </button>
              );
            })}
        </div>
        <div className="border-t border-border p-3">
          {forwardable.length > 0 && (
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Add a comment (optional)"
              aria-label="Add a comment to the forwarded messages"
              className="mb-2 w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary/40"
            />
          )}
          <button
            type="button"
            onClick={() => void handleForward()}
            disabled={targetCount === 0 || busy || forwardable.length === 0}
            className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy
              ? "Forwarding…"
              : targetCount === 0
                ? "Select chats to forward to"
                : `Forward to ${targetCount} ${targetLabel}`}
          </button>
        </div>
      </div>
    </div>
  );
}
