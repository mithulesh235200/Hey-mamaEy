/**
 * Accessibility helpers shared by the whole app.
 *
 *  - announce(): pushes text into ONE persistent polite aria-live region
 *    so screen readers hear new messages without stealing focus. The
 *    region is cleared first so repeating the same text still announces.
 *
 *  - useGlobalFocusTrap(): a single listener covering EVERY modal in the
 *    app. Dialogs self-mark with role="dialog" + aria-modal="true"; this
 *    hook keeps Tab / Shift+Tab cycling inside the top-most dialog, moves
 *    focus in when a dialog opens (unless autoFocus already did), and
 *    hands focus back to the opener when the last dialog closes.
 *    One hook instead of 16 per-dialog copies — future dialogs get it
 *    for free.
 *
 *  - useEscapeClose() + useLayeredEscape(): layered Escape. Every open
 *    surface registers its close callback (newest last); ONE capture-
 *    phase listener fires the newest and swallows the key, so stacked
 *    modals (Settings → device link, broadcast → its info, confirm over
 *    anything) unwind one layer at a time instead of all at once.
 */
import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    // getClientRects() is 0 for display:none (e.g. the desktop-only close
    // button inside a mobile dialog) — invisible controls stay out of the
    // tab cycle.
    (el) => el.getClientRects().length > 0,
  );
}

/** The top-most open modal (dialogs are stacked in DOM paint order). */
function topDialog(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  return all.length > 0 ? (all[all.length - 1] ?? null) : null;
}

/* ----------------------------- live region ----------------------------- */

let liveRegion: HTMLElement | null = null;

/** Announce `message` to screen readers (polite — never interrupts). */
export function announce(message: string): void {
  if (typeof document === "undefined" || !message) return;
  if (!liveRegion || !liveRegion.isConnected) {
    const el = document.createElement("div");
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-atomic", "true");
    el.style.cssText =
      "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0";
    document.body.appendChild(el);
    liveRegion = el;
  }
  const region = liveRegion;
  if (!region) return;
  // Clear, then set on the next tick: assistive tech only announces a
  // change, so an identical repeat ("New message from Ana" twice) would
  // otherwise be swallowed.
  region.textContent = "";
  window.setTimeout(() => {
    region.textContent = message;
  }, 50);
}

/* ----------------------------- focus trap ------------------------------ */

/**
 * Mount once near the app root. Traps Tab inside the open modal, moves
 * focus in on open, restores it on close. See module doc.
 */
export function useGlobalFocusTrap(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const dialog = topDialog();
      if (!dialog) return;
      const items = focusables(dialog);
      const active = document.activeElement;
      const first = items[0] ?? null;
      const last = items[items.length - 1] ?? null;
      if (!first || !last) {
        // Modal with nothing focusable inside: park focus on the dialog.
        e.preventDefault();
        if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
        dialog.focus();
        return;
      }
      if (!dialog.contains(active)) {
        // Focus strayed behind the modal (or never entered): pull it in.
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);

    // Focus in on open / restore on close. Only reacts to mutations that
    // actually add or remove a dialog subtree, so streaming chat updates
    // don't trigger DOM-wide queries.
    let currentTop: HTMLElement | null = null;
    let opener: HTMLElement | null = null;

    const sync = () => {
      const dialog = topDialog();
      if (dialog === currentTop) return;
      if (dialog) {
        // First dialog of a stack: remember what had focus (the button
        // that opened it) so it can be handed back on close.
        if (!currentTop) {
          opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }
        if (!dialog.contains(document.activeElement)) {
          // autoFocus (e.g. the chat-lock PIN field) wins if it already
          // fired; otherwise focus the first control inside.
          const items = focusables(dialog);
          const target = items[0] ?? null;
          if (target) target.focus({ preventScroll: true });
          else {
            if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
            dialog.focus({ preventScroll: true });
          }
        }
      } else if (opener) {
        const back = opener;
        opener = null;
        if (back.isConnected && back.getClientRects().length > 0) {
          back.focus({ preventScroll: true });
        }
      }
      currentTop = dialog;
    };

    const affectsDialog = (node: Node): boolean => {
      if (node.nodeType !== 1) return false;
      const el = node as Element;
      return el.matches('[aria-modal="true"]') || !!el.querySelector('[aria-modal="true"]');
    };

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (affectsDialog(node)) {
            sync();
            return;
          }
        }
        for (const node of record.removedNodes) {
          if (affectsDialog(node)) {
            sync();
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    sync(); // a dialog may already be up (e.g. chat lock on first paint)

    return () => {
      document.removeEventListener("keydown", onKey);
      observer.disconnect();
    };
  }, []);
}

/* --------------------------- layered Escape --------------------------- */

// Open surfaces register here while open, newest last. The capture-phase
// dispatcher below fires only the newest entry, so a stack of modals
// closes one layer per press. Handlers receive the KeyboardEvent for the
// rare case that needs it (ForwardDialog peeks at the event target).
const escapeStack: Array<(event: KeyboardEvent) => void> = [];

/**
 * Layered Escape for one surface. Call it unconditionally; `enabled`
 * gates registration for dialogs that stay mounted while closed (the
 * chat info modal) — everything else is conditionally rendered, so
 * mounting IS opening. Registration order follows open order (a modal
 * can only appear on top of what is already there), and the ref keeps a
 * dialog's position stable across re-renders — re-registering on every
 * inline-arrow identity change would shuffle the stack.
 */
export function useEscapeClose(onClose: (event: KeyboardEvent) => void, enabled = true): void {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    if (!enabled) return;
    const fire = (event: KeyboardEvent) => ref.current(event);
    escapeStack.push(fire);
    return () => {
      const index = escapeStack.lastIndexOf(fire);
      if (index !== -1) escapeStack.splice(index, 1);
    };
  }, [enabled]);
}

/**
 * Mount once next to useGlobalFocusTrap. Capture phase runs before every
 * bubble-phase Escape handler in the app (per-dialog listeners,
 * ChatPanel's overlay chain, Settings' window hook) and stopPropagation
 * keeps them from ever seeing the key — only the top of the stack
 * reacts. With no registered surface the event passes through untouched,
 * so menus and the overlay chain behave exactly as before.
 */
export function useLayeredEscape(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const top = escapeStack[escapeStack.length - 1];
      if (!top) return;
      event.stopPropagation();
      top(event);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
}
