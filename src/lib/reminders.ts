/**
 * "Remind me": attach a local alarm to any message. When its time comes the
 * app pings you (toast + desktop notification, if enabled) with a button
 * that jumps straight to the reminded message.
 *
 * Local-only (localStorage) — nothing leaves the device — and wiped with
 * the identity, like drafts and quick replies. Fires while the app is
 * open; anything overdue fires the next time the app loads.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { showDesktopNotification } from "./desktopNotifications";

export type Reminder = {
  id: string;
  spaceId: string;
  messageId: string;
  /** Epoch ms when the reminder fires. */
  at: number;
  /** Short message preview shown in the toast / notification body. */
  preview: string;
};

const KEY = "heymamaey.reminders.v1";
const TICK_MS = 10_000;
const MAX_REMINDERS = 100;

let items: Reminder[] = [];
const listeners = new Set<() => void>();
const EMPTY: Reminder[] = [];
let tickerId: number | null = null;

function emit() {
  listeners.forEach((listener) => listener());
}

function isReminder(value: unknown): value is Reminder {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<Reminder>;
  return (
    typeof v.id === "string" &&
    typeof v.spaceId === "string" &&
    typeof v.messageId === "string" &&
    typeof v.at === "number" &&
    typeof v.preview === "string"
  );
}

function readStore(): Reminder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isReminder).slice(0, MAX_REMINDERS);
  } catch {
    return [];
  }
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full/denied — reminders are best-effort */
  }
}

function drop(id: string) {
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  persist();
  emit();
}

/** Open the chat that owns the message, then scroll to + flash it. */
async function jumpTo(spaceId: string, messageId: string): Promise<void> {
  // Dynamic import: heymama imports this module for the identity wipe, so a
  // static import here would create a cycle at module-eval time.
  const { setActiveSpace, requestMessageJump } = await import("./heymama");
  setActiveSpace(spaceId);
  requestMessageJump(messageId);
}

/** Fire every reminder whose time has come, then forget it. */
async function flushDue(): Promise<void> {
  const now = Date.now();
  const due = items.filter((item) => item.at <= now);
  if (due.length === 0) return;
  for (const item of due) {
    // Another tab may have cancelled it while we awaited — re-check the
    // stored list right before firing so it never pings twice.
    if (!readStore().some((stored) => stored.id === item.id)) {
      drop(item.id);
      continue;
    }
    drop(item.id);
    toast("Reminder", {
      description: item.preview,
      // Long enough that a toast seen after coming back to the tab is
      // still actionable — the desktop notification covers the away case.
      duration: 20_000,
      action: {
        label: "Open",
        onClick: () => void jumpTo(item.spaceId, item.messageId),
      },
    });
    showDesktopNotification({
      title: "Reminder",
      body: item.preview,
      tag: `reminder-${item.id}`,
      onClick: () => void jumpTo(item.spaceId, item.messageId),
    });
  }
}

function ensureTicker() {
  if (tickerId !== null || typeof window === "undefined") return;
  tickerId = window.setInterval(() => void flushDue(), TICK_MS);
}

/** Reactive snapshot — components filter by message id. */
export function useReminders(): Reminder[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => items,
    () => EMPTY,
  );
}

/**
 * Set (or replace) the reminder on a message — one reminder per message.
 * A time already in the past fires immediately.
 */
export function addReminder(input: {
  spaceId: string;
  messageId: string;
  at: number;
  preview: string;
}): Reminder {
  const item: Reminder = {
    id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    spaceId: input.spaceId,
    messageId: input.messageId,
    at: input.at,
    preview: input.preview.slice(0, 160),
  };
  items = [...items.filter((other) => other.messageId !== input.messageId), item].sort(
    (a, b) => a.at - b.at,
  );
  persist();
  emit();
  ensureTicker();
  // A custom time in the past should ping right away, not on the next tick.
  if (item.at <= Date.now()) void flushDue();
  return item;
}

export function cancelReminder(id: string): void {
  drop(id);
}

/** Wipe the whole store (fresh identity / duress — nothing outlives its owner). */
export function clearReminders(): void {
  items = [];
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  emit();
}

items = readStore();
if (items.length > 0) {
  ensureTicker();
  // Anything that came due while the app was closed pings on next open.
  void flushDue();
}
