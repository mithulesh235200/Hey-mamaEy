// One styled confirmation dialog for the whole app (gap: confirm-dialog
// cleanup). Replaces every native window.confirm — which could not be
// themed, translated or trapped for focus — with a promise-based ask:
//
//   if (!(await confirmAction({ title: "Leave this chat?" }))) return;
//
// The store is a tiny module singleton: ConfirmHost (mounted last in the
// app tree so it paints above every other dialog) subscribes and renders
// whatever ask is pending. Resolving settles the promise and clears it.

export type ConfirmOptions = {
  /** Short bold question, shown as the dialog heading. */
  title: string;
  /** Optional detail paragraph(s) under the title (newlines are kept). */
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  destructive?: boolean;
};

let pending: ConfirmOptions | null = null;
let resolvePending: ((ok: boolean) => void) | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Opens the shared confirm dialog; resolves true only on Confirm. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    // A second ask while one is open cancels the first (never leaks a promise).
    resolvePending?.(false);
    pending = options;
    resolvePending = resolve;
    emit();
  });
}

/** The ask currently waiting, or null. */
export function readConfirm(): ConfirmOptions | null {
  return pending;
}

/** Settle the open ask (true = confirm, false = cancel/backdrop/Escape). */
export function settleConfirm(ok: boolean): void {
  const resolve = resolvePending;
  pending = null;
  resolvePending = null;
  resolve?.(ok);
  emit();
}

/** Subscribe to ask changes; returns the unsubscribe function. */
export function subscribeConfirm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
