import { useEffect, useState } from "react";
import { Check, Megaphone, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { sendMessage, type Space } from "@/lib/heymama";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import {
  createBroadcastList,
  loadBroadcastLists,
  saveBroadcastLists,
  type BroadcastList,
} from "@/lib/broadcastLists";

/**
 * New broadcast: pick (or create) a saved list of chats, type one message,
 * and it goes out to every recipient as a normal new message in their own
 * room. The fan-out happens here on the client so each room keeps its own
 * encryption + signature — the server never sees a broadcast, only N
 * ordinary room messages.
 */
export function BroadcastDialog({ spaces, onClose }: { spaces: Space[]; onClose: () => void }) {
  const [lists, setLists] = useState<BroadcastList[]>(() => loadBroadcastLists());
  const [activeId, setActiveId] = useState<string | null>(() => lists[0]?.id ?? null);
  const [showNew, setShowNew] = useState(lists.length === 0);
  const [newName, setNewName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const contacts = useContacts();

  useEffect(() => {
    saveBroadcastLists(lists);
  }, [lists]);

  // Escape closes the dialog (same contract as ForwardDialog).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // A list can only point at chats that still exist; keep the active id on a
  // surviving list so deleting the last one doesn't strand the UI.
  const active = lists.find((l) => l.id === activeId) ?? null;
  const existingIds = new Set(spaces.map((s) => s.id));
  const recipients = active ? active.spaceIds.filter((id) => existingIds.has(id)) : [];
  const recipientSet = new Set(recipients);
  const allSelected = spaces.length > 0 && recipients.length === spaces.length;

  const updateActive = (fn: (list: BroadcastList) => BroadcastList) => {
    if (!active) return;
    setLists((prev) => prev.map((l) => (l.id === active.id ? fn(l) : l)));
  };

  const createNew = () => {
    const list = createBroadcastList(newName, lists.length);
    setLists((prev) => [...prev, list]);
    setActiveId(list.id);
    setNewName("");
    setShowNew(false);
  };

  const deleteActive = () => {
    if (!active) return;
    if (!window.confirm(`Delete the broadcast list "${active.name || "Untitled"}"?`)) return;
    const remaining = lists.filter((l) => l.id !== active.id);
    setLists(remaining);
    setActiveId(remaining[0]?.id ?? null);
    setShowNew(remaining.length === 0);
    toast.info("Broadcast list deleted");
  };

  const toggleSpace = (spaceId: string) => {
    if (!active) return;
    updateActive((l) => ({
      ...l,
      spaceIds: l.spaceIds.includes(spaceId)
        ? l.spaceIds.filter((id) => id !== spaceId)
        : [...l.spaceIds, spaceId],
    }));
  };

  const toggleAll = () => {
    if (!active) return;
    updateActive((l) => ({ ...l, spaceIds: allSelected ? [] : spaces.map((s) => s.id) }));
  };

  const send = async () => {
    if (busy) return;
    const body = text.trim();
    if (!body) {
      toast.error("Type a message first");
      return;
    }
    if (recipients.length === 0) {
      toast.error("Choose at least one chat for this list");
      return;
    }
    setBusy(true);
    let sent = 0;
    const failed: string[] = [];
    for (const spaceId of recipients) {
      // One ordinary send per room: own encryption, own signature, own
      // membership checks — a locked / read-only / offline room fails alone
      // instead of taking the whole broadcast down.
      const ok = await sendMessage({ spaceId, kind: "text", text: body });
      if (ok) {
        sent += 1;
      } else {
        const target = spaces.find((s) => s.id === spaceId);
        failed.push(target ? chatTitleFor(target, contacts) : "a chat");
      }
    }
    setBusy(false);
    if (sent === recipients.length) {
      toast.success(`Broadcast sent to ${sent} chat${sent === 1 ? "" : "s"}`);
      setText("");
      onClose();
    } else if (sent > 0) {
      toast.info(`Sent to ${sent} of ${recipients.length} chats`, {
        description: `${failed.join(", ")} didn't accept it — locked, read-only or offline.`,
      });
    } else {
      toast.error("Broadcast couldn't be sent", {
        description: "The chats may be locked or read-only, or you're offline.",
      });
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
        aria-label="New broadcast"
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Megaphone className="size-4 text-primary" /> New broadcast
          </h2>
          <button type="button" onClick={onClose} aria-label="Close broadcast">
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>

        <div className="thin-scroll space-y-4 overflow-y-auto p-4">
          {/* Saved lists */}
          <div className="space-y-2">
            <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
              List
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {lists.map((l) => {
                const count = l.spaceIds.filter((id) => existingIds.has(id)).length;
                const isActive = l.id === activeId;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setActiveId(l.id)}
                    aria-pressed={isActive}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-foreground hover:bg-secondary/70"
                    }`}
                  >
                    {l.name.trim() || "Untitled"}{" "}
                    <span className="tabular-nums opacity-70">{count}</span>
                  </button>
                );
              })}
              {showNew ? (
                <span className="flex items-center gap-1">
                  <input
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value.slice(0, 40))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        createNew();
                      }
                    }}
                    placeholder="List name"
                    aria-label="New list name"
                    className="w-32 rounded-full border border-border bg-background px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                  <button
                    type="button"
                    onClick={createNew}
                    aria-label="Create list"
                    className="rounded-full bg-primary p-1.5 text-primary-foreground"
                  >
                    <Check className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNew(false);
                      setNewName("");
                    }}
                    aria-label="Cancel new list"
                    className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNew(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary"
                >
                  <Plus className="size-3" /> New
                </button>
              )}
            </div>
          </div>

          {active && (
            <>
              {/* Rename / delete the active list */}
              <div className="flex items-center gap-2">
                <input
                  value={active.name}
                  onChange={(e) =>
                    updateActive((l) => ({ ...l, name: e.target.value.slice(0, 40) }))
                  }
                  aria-label="Broadcast list name"
                  placeholder="List name"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
                <button
                  type="button"
                  onClick={deleteActive}
                  aria-label="Delete broadcast list"
                  title="Delete list"
                  className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>

              {/* Recipients */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                    Chats · {recipients.length} selected
                  </p>
                  <button
                    type="button"
                    onClick={toggleAll}
                    disabled={spaces.length === 0}
                    className="text-[0.6875rem] font-semibold text-primary hover:underline disabled:opacity-50"
                  >
                    {allSelected ? "Clear all" : "Select all"}
                  </button>
                </div>
                <div className="thin-scroll max-h-44 overflow-y-auto rounded-xl border border-border p-1">
                  {spaces.length === 0 && (
                    <p className="p-4 text-center text-xs text-muted-foreground">
                      Join or create a chat first.
                    </p>
                  )}
                  {spaces.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-secondary"
                    >
                      <input
                        type="checkbox"
                        checked={recipientSet.has(s.id)}
                        onChange={() => toggleSpace(s.id)}
                        className="size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">
                          {chatTitleFor(s, contacts)}
                        </span>
                        <span className="font-mono text-[0.625rem] text-muted-foreground">
                          {s.code}
                        </span>
                      </span>
                      {(s.isReadonly || s.isLocked) && (
                        <span
                          className="shrink-0 text-[0.625rem] font-semibold text-muted-foreground"
                          title={s.isReadonly ? "Read-only chat" : "Locked chat"}
                        >
                          {s.isReadonly ? "Read-only" : "Locked"}
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {lists.length === 0 && (
            <p className="rounded-xl border border-dashed border-border p-3 text-center text-[0.6875rem] text-muted-foreground">
              Create a list of chats once, then send the same message to all of them in one tap.
            </p>
          )}

          {/* Message */}
          <label className="block space-y-1.5">
            <span className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
              Message
            </span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="Type your broadcast…"
              className="thin-scroll w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </label>
        </div>

        <div className="border-t border-border p-3">
          <button
            type="button"
            onClick={() => void send()}
            disabled={busy || recipients.length === 0 || text.trim().length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-transform hover:scale-[1.01] disabled:opacity-50"
          >
            <Megaphone className="size-4" />
            {busy
              ? "Sending…"
              : `Broadcast to ${recipients.length} chat${recipients.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
