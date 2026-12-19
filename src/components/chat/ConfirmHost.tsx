// The one confirm dialog every window.confirm used to open natively.
// Mounted LAST in the app tree: the global focus trap picks the final
// [aria-modal="true"] element in the DOM, so this host is automatically the
// top of the stack — Tab stays inside, focus returns to the opener, and the
// underlying dialog's Escape handler never sees the key (capture phase).
import { useEffect, useState } from "react";
import { readConfirm, settleConfirm, subscribeConfirm, type ConfirmOptions } from "@/lib/confirm";

export function ConfirmHost() {
  const [options, setOptions] = useState<ConfirmOptions | null>(readConfirm);

  useEffect(() => subscribeConfirm(() => setOptions(readConfirm())), []);

  // Escape always means "no" here — and stops propagation so the dialog
  // underneath (Settings, chat info, …) doesn't close with it.
  useEffect(() => {
    if (!options) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      settleConfirm(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [options]);

  if (!options) return null;

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(event) => {
        // Tap/click on the backdrop = cancel (same as Escape).
        if (event.target === event.currentTarget) settleConfirm(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={options.title}
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl"
      >
        <h2 className="text-base font-bold text-foreground">{options.title}</h2>
        {options.message && (
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {options.message}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => settleConfirm(false)}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
          >
            {options.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => settleConfirm(true)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 ${
              options.destructive ? "bg-destructive" : "bg-primary"
            }`}
          >
            {options.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
