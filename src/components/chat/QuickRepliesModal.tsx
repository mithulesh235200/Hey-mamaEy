import { useState } from "react";
import { Plus, Trash2, X, Zap } from "lucide-react";
import { removeQuickReply, saveQuickReply, useQuickReplies } from "@/lib/quickReplies";

/**
 * Quick replies manager: save the answers you send often, then insert
 * them from the composer by typing "/shortcut". Local-only storage.
 *
 * Escape is handled by ChatPanel's global chain (same as the other
 * header modals), so this component only manages its own form state.
 */
export function QuickRepliesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const replies = useQuickReplies();
  const [shortcut, setShortcut] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSave = () => {
    if (!shortcut.trim() || !body.trim()) {
      setError("Add both a shortcut and the reply text.");
      return;
    }
    if (!saveQuickReply(shortcut, body)) {
      setError("Couldn't save that reply — check the fields.");
      return;
    }
    setShortcut("");
    setBody("");
    setError("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="flex max-h-[85vh] w-full max-w-md flex-col rounded-3xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Zap className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Quick replies</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick replies"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="mt-3 text-[0.6875rem] text-muted-foreground">
          Type <span className="font-mono font-bold text-primary">/</span> in the message box to
          insert a reply. Shortcuts can&apos;t contain spaces.
        </p>

        {/* Add / replace a reply */}
        <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted/20 p-3">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-sm font-bold text-primary">/</span>
            <input
              value={shortcut}
              onChange={(event) => {
                setShortcut(event.target.value);
                setError("");
              }}
              placeholder="shortcut (e.g. onmyway)"
              aria-label="Shortcut"
              maxLength={32}
              className="min-w-0 flex-1 rounded-lg bg-card px-2.5 py-1.5 font-mono text-xs outline-none ring-1 ring-input focus:ring-primary"
            />
          </div>
          <textarea
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              setError("");
            }}
            placeholder="The reply text (e.g. On my way!)"
            aria-label="Reply text"
            rows={3}
            maxLength={2000}
            className="thin-scroll w-full resize-none rounded-lg bg-card px-2.5 py-2 text-xs outline-none ring-1 ring-input focus:ring-primary"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[0.625rem] text-destructive">{error}</span>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" /> Save
            </button>
          </div>
        </div>

        {/* Saved replies */}
        <div className="thin-scroll mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
          {replies.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[0.6875rem] text-muted-foreground">
              No quick replies yet — add your first one above.
            </p>
          ) : (
            replies.map((reply) => (
              <div
                key={reply.id}
                className="flex items-start gap-2 rounded-xl border border-border px-3 py-2"
              >
                <span className="mt-0.5 shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-primary">
                  /{reply.shortcut}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-xs text-foreground">
                  {reply.text}
                </span>
                <button
                  type="button"
                  onClick={() => removeQuickReply(reply.id)}
                  aria-label={`Delete quick reply ${reply.shortcut}`}
                  title="Delete"
                  className="mt-0.5 shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
