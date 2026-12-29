import { useState } from "react";
import { Lock } from "lucide-react";
import { recoverWithAccessKey, unlockApp, validateLockPasscode } from "@/lib/appLock";

type Props = {
  onUnlocked: () => void;
};

/**
 * The entire app until the lock is satisfied. Renders nothing of the real
 * identity: no sidebar, no chats, no names — just a passcode prompt (or the
 * permanent-access-key recovery flow). Every failure path stays on this
 * screen with a `role="alert"` error.
 */
export function LockScreen({ onUnlocked }: Props) {
  const [mode, setMode] = useState<"passcode" | "recovery">("passcode");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const attempt = value;
    setError("");

    if (mode === "passcode") {
      const problem = validateLockPasscode(attempt);
      if (problem) {
        setError(problem);
        return;
      }
      setBusy(true);
      try {
        const result = await unlockApp(attempt);
        if (result.ok) onUnlocked();
        else setError(result.error);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!attempt.trim()) {
      setError("Enter your permanent access key.");
      return;
    }
    setBusy(true);
    try {
      const result = await recoverWithAccessKey(attempt);
      if (result.ok) onUnlocked();
      else setError(result.error);
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: "passcode" | "recovery") => {
    setMode(next);
    setValue("");
    setError("");
  };

  return (
    <main
      data-testid="app-lock"
      className="flex h-screen h-[100dvh] items-center justify-center overflow-hidden bg-background px-6 text-foreground"
    >
      <div className="flex w-full max-w-xs flex-col items-center text-center">
        <img
          src="/heymama.jpeg"
          srcSet="/heymama-160.webp 160w, /heymama-320.webp 320w, /heymama.jpeg 512w"
          sizes="64px"
          width={64}
          height={64}
          alt=""
          className="size-16 rounded-2xl object-cover shadow-lg glow-ring"
        />
        <h1 className="mt-4 text-base font-bold">HeyMamaEy</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {mode === "passcode"
            ? "Enter your passcode to unlock."
            : "Enter your permanent access key to recover."}
        </p>

        <div className="mt-5 flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Lock className="size-5" aria-hidden="true" />
        </div>

        <input
          type="password"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => e.key === "Enter" && void submit()}
          placeholder={mode === "passcode" ? "Passcode" : "XXXXX-XXXXX-XXXXX-XXXXX"}
          aria-label={mode === "passcode" ? "Lock passcode" : "Recovery access key"}
          autoComplete={mode === "passcode" ? "current-password" : "off"}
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
          aria-label={mode === "passcode" ? "Unlock" : "Recover"}
          onClick={() => void submit()}
          disabled={busy}
          className="mt-3 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {busy ? "Checking…" : mode === "passcode" ? "Unlock" : "Recover"}
        </button>

        <button
          type="button"
          onClick={() => switchMode(mode === "passcode" ? "recovery" : "passcode")}
          className="mt-3 text-xs font-medium text-muted-foreground underline hover:text-foreground transition-colors"
        >
          {mode === "passcode" ? "Forgot passcode?" : "Back to passcode"}
        </button>
      </div>
    </main>
  );
}
