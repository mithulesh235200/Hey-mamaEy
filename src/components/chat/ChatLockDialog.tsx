import { useState } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { validateLockPasscode } from "@/lib/appLock";
import { lockChat, revealLockedChats, setChatLockPin } from "@/lib/chatLock";

type Props = {
  /**
   * "setup": no credential exists yet — create the Chat Lock PIN, then lock
   * `codes`. "reveal": enter the passcode to open `codes` this session.
   */
  mode: "setup" | "reveal";
  codes: string[];
  onClose: () => void;
};

/** Backdrop dialog for creating the Chat Lock PIN or revealing locked chats. */
export function ChatLockDialog({ mode, codes, onClose }: Props) {
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const attempt = value;
    setError("");

    if (mode === "setup") {
      const problem = validateLockPasscode(attempt);
      if (problem) {
        setError(problem);
        return;
      }
      if (attempt !== confirm) {
        setError("The two PINs don't match.");
        return;
      }
      setBusy(true);
      try {
        const pinProblem = await setChatLockPin(attempt);
        if (pinProblem) {
          setError(pinProblem);
          return;
        }
        for (const code of codes) lockChat(code);
        toast.success("Chat locked", {
          description: "Hidden from your list — enter your PIN to open it.",
        });
        onClose();
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const problem = await revealLockedChats(codes, attempt);
      if (problem) setError(problem);
      else onClose();
    } finally {
      setBusy(false);
    }
  };

  const setup = mode === "setup";

  // Escape closes — layered: while the lock screen is up it owns the key,
  // so nothing behind it can dismiss.
  useEscapeClose(onClose);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={setup ? "Create Chat Lock PIN" : "Unlock locked chats"}
        className="flex w-full max-w-xs flex-col items-center space-y-4 rounded-3xl border border-border bg-card p-5 text-center shadow-2xl"
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
          <LockKeyhole className="size-6" aria-hidden="true" />
        </div>
        <div>
          <h3 className="text-sm font-bold">{setup ? "Create Chat Lock PIN" : "Locked chats"}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {setup
              ? "You'll enter this passcode whenever you open a locked chat."
              : "Enter your passcode to open them on this session."}
          </p>
        </div>

        <input
          type="password"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (setup && !confirm) {
              const first = document.getElementById("chat-lock-confirm");
              first?.focus();
              return;
            }
            void submit();
          }}
          placeholder="Passcode"
          aria-label={setup ? "New Chat Lock PIN" : "Chat lock passcode"}
          autoComplete={setup ? "new-password" : "current-password"}
          spellCheck={false}
          maxLength={64}
          autoFocus
          className="w-full rounded-xl bg-background px-3.5 py-2.5 text-center font-mono text-sm text-foreground outline-none ring-1 ring-input focus:ring-primary"
        />

        {setup && (
          <input
            id="chat-lock-confirm"
            type="password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => e.key === "Enter" && void submit()}
            placeholder="Repeat passcode"
            aria-label="Repeat Chat Lock PIN"
            autoComplete="new-password"
            spellCheck={false}
            maxLength={64}
            className="w-full rounded-xl bg-background px-3.5 py-2.5 text-center font-mono text-sm text-foreground outline-none ring-1 ring-input focus:ring-primary"
          />
        )}

        {error && (
          <p role="alert" className="text-xs font-semibold text-destructive">
            {error}
          </p>
        )}

        <div className="flex w-full gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-secondary py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className="flex-1 rounded-xl bg-primary py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Checking…" : setup ? "Create & lock" : "Unlock"}
          </button>
        </div>
      </div>
    </div>
  );
}
