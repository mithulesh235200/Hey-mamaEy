import { useSyncExternalStore } from "react";
import { toast } from "sonner";

// "Send later": a message queued on this device that goes out when its time
// comes. Local-only — the queue lives under heymamaey.* so the duress sweep
// takes it with everything else. Sends only happen while the app is open.

export type ScheduledMessage = {
  id: string;
  spaceId: string;
  text: string;
  /** Epoch ms when the message should go out. */
  at: number;
  /** Failed attempts so far (offline etc.) — bumped on every retry. */
  attempts?: number;
};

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
    typeof v.at === "number"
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
        drop(item.id);
        toast.success("Scheduled message sent");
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
}): ScheduledMessage {
  const item: ScheduledMessage = {
    id: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    spaceId: input.spaceId,
    text: input.text,
    at: input.at,
    attempts: 0,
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
