import { useSyncExternalStore } from "react";
import { toast } from "sonner";

// "Send later": a message queued on this device that goes out when its time
// comes. Local-only — the queue lives under heymamaey.* so the duress sweep
// takes it with everything else. Sends only happen while the app is open.

/** How a scheduled message keeps coming back after each successful send. */
const REPEAT_IDS = ["daily", "weekdays", "weekly", "monthly"] as const;
export type RepeatId = (typeof REPEAT_IDS)[number];

export const REPEAT_OPTIONS: { id: RepeatId; label: string }[] = [
  { id: "daily", label: "Every day" },
  { id: "weekdays", label: "Weekdays (Mon–Fri)" },
  { id: "weekly", label: "Every week" },
  { id: "monthly", label: "Every month" },
];

/** Human label for the picker and the pending-list badge. */
export function repeatLabel(repeat: RepeatId): string {
  return REPEAT_OPTIONS.find((option) => option.id === repeat)?.label ?? repeat;
}

export type ScheduledMessage = {
  id: string;
  spaceId: string;
  text: string;
  /** Epoch ms when the message should go out. */
  at: number;
  /** Failed attempts so far (offline etc.) — bumped on every retry. */
  attempts?: number;
  /** Series id — after a successful send the item re-arms for its next slot. */
  repeat?: RepeatId;
  /**
   * The slot the series is currently on: set once at schedule time and
   * advanced on every send. Retries push `at` forward by a minute, so the
   * series always counts from THIS — that's what keeps it exactly on its
   * original time of day instead of drifting later with every hiccup.
   */
  slotAt?: number;
};

/**
 * The next slot of a series, keeping the same time of day: +1 day (skipping
 * weekends for "weekdays"), +7 days, or the same date next month clamped to
 * that month's length (Jan 31 → Feb 28/29 — a series must never crash).
 */
export function nextOccurrence(from: number, repeat: RepeatId): number {
  const d = new Date(from);
  switch (repeat) {
    case "daily":
      d.setDate(d.getDate() + 1);
      return d.getTime();
    case "weekdays":
      do {
        d.setDate(d.getDate() + 1);
      } while (d.getDay() === 0 || d.getDay() === 6);
      return d.getTime();
    case "weekly":
      d.setDate(d.getDate() + 7);
      return d.getTime();
    case "monthly": {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, lastDay));
      return d.getTime();
    }
  }
}

const KEY = "heymamaey.scheduled.v1";
const TICK_MS = 10_000;
const RETRY_MS = 60_000;
const MAX_ATTEMPTS = 5;

let items: ScheduledMessage[] = [];
const listeners = new Set<() => void>();
const EMPTY: ScheduledMessage[] = [];
let tickerId: number | null = null;

function emit() {
  listeners.forEach((listener) => listener());
}

function isScheduled(value: unknown): value is ScheduledMessage {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ScheduledMessage>;
  return (
    typeof v.id === "string" &&
    typeof v.spaceId === "string" &&
    typeof v.text === "string" &&
    typeof v.at === "number" &&
    (v.repeat === undefined || REPEAT_IDS.includes(v.repeat)) &&
    (v.slotAt === undefined || typeof v.slotAt === "number")
  );
}

/** Read the queue straight from storage (fresh copy — see flushDue). */
function readStore(): ScheduledMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isScheduled).slice(0, 50);
  } catch {
    return [];
  }
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full/denied — scheduling is best-effort */
  }
}

function drop(id: string) {
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  persist();
  emit();
}

function retry(item: ScheduledMessage) {
  const attempts = (item.attempts ?? 0) + 1;
  if (attempts >= MAX_ATTEMPTS) {
    // A series never dies from one bad stretch (a few minutes offline):
    // skip to its next slot instead of dropping the whole schedule.
    if (item.repeat && rearm(item)) {
      toast.error("Couldn't send a scheduled message — skipped to the next one.");
      return;
    }
    drop(item.id);
    toast.error("Couldn't send a scheduled message — check your connection.");
    return;
  }
  items = items.map((item2) =>
    item2.id === item.id ? { ...item2, attempts, at: Date.now() + RETRY_MS } : item2,
  );
  persist();
  emit();
}

/**
 * Line a series up for its NEXT slot after a send (or a failed streak).
 * The stored queue is the source of truth: a series cancelled in another
 * tab while this send was in flight must NOT come back. Slots missed while
 * the app was closed collapse into a single catch-up copy — one late send,
 * not five.
 *
 * Returns false when there is nothing left to re-arm (not a series, or
 * cancelled elsewhere) so the caller can fall back to one-shot behaviour.
 */
function rearm(item: ScheduledMessage): boolean {
  const stored = readStore();
  const found = stored.find((s) => s.id === item.id);
  if (!found || !found.repeat) return false;
  const base = found.slotAt ?? found.at;
  const now = Date.now();
  let next = nextOccurrence(base, found.repeat);
  while (next <= now) next = nextOccurrence(next, found.repeat);
  items = stored
    .map((s) => (s.id === item.id ? { ...s, at: next, slotAt: next, attempts: 0 } : s))
    .sort((a, b) => a.at - b.at);
  persist();
  emit();
  return true;
}

/** Push out every message whose time has come. */
async function flushDue(): Promise<void> {
  const now = Date.now();
  const due = items.filter((item) => item.at <= now);
  if (due.length === 0) return;
  const { sendMessage } = await import("./heymama");
  for (const item of due) {
    // Another tab may have sent/cancelled it while we awaited — check the
    // stored queue right before writing so a second copy never goes out.
    if (!readStore().some((stored) => stored.id === item.id)) {
      drop(item.id);
      continue;
    }
    try {
      const ok = await sendMessage({ spaceId: item.spaceId, kind: "text", text: item.text });
      if (ok) {
        if (item.repeat) {
          const again = rearm(item);
          toast.success(
            again ? "Recurring message sent — next one lined up" : "Scheduled message sent",
          );
        } else {
          drop(item.id);
          toast.success("Scheduled message sent");
        }
      } else {
        retry(item);
      }
    } catch {
      retry(item);
    }
  }
}

function ensureTicker() {
  if (tickerId !== null || typeof window === "undefined") return;
  tickerId = window.setInterval(() => void flushDue(), TICK_MS);
}

/** Reactive snapshot of the whole queue (component filters by space). */
export function useScheduled(): ScheduledMessage[] {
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

/** Queue a message for later. Returns the stored item (for immediate UI). */
export function scheduleMessage(input: {
  spaceId: string;
  text: string;
  at: number;
  /** Omit for a one-shot message; set for a series that re-arms itself. */
  repeat?: RepeatId;
}): ScheduledMessage {
  const item: ScheduledMessage = {
    id: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    spaceId: input.spaceId,
    text: input.text,
    at: input.at,
    attempts: 0,
    ...(input.repeat ? { repeat: input.repeat, slotAt: input.at } : {}),
  };
  items = [...items, item].sort((a, b) => a.at - b.at);
  persist();
  emit();
  ensureTicker();
  return item;
}

/** Cancel one queued message (before it goes out). */
export function cancelScheduled(id: string): void {
  drop(id);
}

/** Wipe the whole queue (fresh identity / duress — nothing outlives its owner). */
export function clearScheduled(): void {
  if (items.length === 0) {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    return;
  }
  items = [];
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  emit();
}

items = readStore();
if (items.length > 0) ensureTicker();
