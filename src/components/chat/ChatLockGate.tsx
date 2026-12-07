import { useState } from "react";
import { ChevronLeft, LockKeyhole } from "lucide-react";
import type { Space } from "@/lib/heymama";
import { revealLockedChats } from "@/lib/chatLock";

type Props = {
  space: Space;
  onOpenSidebar: () => void;
};

/**
 * Stands in for ChatPanel while its Space is locked and unauthenticated.
 * It reveals nothing about the conversation — no title, no last message,
 * no member list — only that a locked chat exists behind the passcode.
 * Every failure path stays on this screen with a `role="alert"` error.
 */
export function ChatLockGate({ space, onOpenSidebar }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const attempt = value;
    setError("");
    setBusy(true);
    try {
      const problem = await revealLockedChats([space.code], attempt);
      if (problem) setError(problem);
      else setValue("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      data-testid="chat-lock-gate"
      aria-label="Locked chat"
      className="flex h-full flex-1 items-center justify-center overflow-y-auto bg-background px-6 py-10 text-foreground"
    >
      <div className="flex w-full max-w-xs flex-col items-center text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <LockKeyhole className="size-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-base font-bold">This chat is locked</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Enter your passcode to open it. Nothing from this conversation shows until then.
        </p>

        <input
          type="password"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => e.key === "Enter" && void submit()}
          placeholder="Passcode"
          aria-label="Chat lock passcode"
          autoComplete="current-password"
          spellCheck={false}
          maxLength={64}
          autoFocus
          className="mt-4 w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-center font-mono text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />

        {error && (
          <p role="alert" className="mt-2 text-xs font-semibold text-destructive">
            {error}
          </p>
        )}

        <button
          type="button"
          aria-label="Unlock chat"
          onClick={() => void submit()}
          disabled={busy}
          className="mt-3 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {busy ? "Checking…" : "Unlock"}
        </button>

        <button
          type="button"
          onClick={onOpenSidebar}
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline hover:text-foreground transition-colors md:hidden"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          Back to chats
        </button>
      </div>
    </main>
  );
}
