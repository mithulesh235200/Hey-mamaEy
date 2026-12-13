// WhatsApp-style broadcast lists: a NAMED set of chats you compose one
// message for and fan out to. Each recipient receives it as a normal new
// message in their own room (never a "Forwarded" copy) — the send itself is a
// client-side fan-out because every room is encrypted and signed with that
// room's key before it leaves the device (see insertMessage), which a server
// RPC could never do.
//
// The lists are a local compose convenience: they hold space ids only, are
// never uploaded (uploading would leak which rooms you're in), and live under
// the `heymamaey.*` localStorage key so the duress vault sweeps them with
// everything else.

const STORAGE_KEY = "heymamaey.broadcastlists.v1";
const MAX_LISTS = 50;
const MAX_NAME_LENGTH = 40;
const MAX_RECIPIENTS_PER_LIST = 200;

export type BroadcastList = {
  id: string;
  name: string;
  spaceIds: string[];
  createdAt: number;
};

function randomId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** SSR-safe + tolerant of junk: unreadable storage just means "no lists". */
export function loadBroadcastLists(): BroadcastList[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const lists: BroadcastList[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Partial<BroadcastList>;
      if (typeof rec.id !== "string" || typeof rec.name !== "string") continue;
      if (!Array.isArray(rec.spaceIds)) continue;
      lists.push({
        id: rec.id,
        name: rec.name.slice(0, MAX_NAME_LENGTH),
        spaceIds: rec.spaceIds
          .filter((id): id is string => typeof id === "string")
          .slice(0, MAX_RECIPIENTS_PER_LIST),
        createdAt: typeof rec.createdAt === "number" ? rec.createdAt : 0,
      });
      if (lists.length >= MAX_LISTS) break;
    }
    return lists;
  } catch {
    return [];
  }
}

export function saveBroadcastLists(lists: BroadcastList[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lists.slice(0, MAX_LISTS)));
  } catch {
    /* storage blocked — lists just won't survive reloads */
  }
}

export function createBroadcastList(name: string, existingCount: number): BroadcastList {
  return {
    id: randomId(),
    name: (name.trim() || `Broadcast ${existingCount + 1}`).slice(0, MAX_NAME_LENGTH),
    spaceIds: [],
    createdAt: Date.now(),
  };
}

/* ---------- Broadcast log: WHO actually read it ---------- */

/** One chat's copy of a broadcast: where it landed and its message id. */
export type BroadcastDelivery = {
  spaceId: string;
  messageId: string;
};

/**
 * A sent broadcast, remembered on THIS device only — the same privacy rule
 * as the lists themselves (never uploaded: the server must not learn which
 * rooms you are in). The message ids let us ask the EXISTING read-receipt
 * RPC who has opened each copy, which is the thing WhatsApp and every other
 * app deliberately never tell you.
 */
export type BroadcastRecord = {
  id: string;
  listName: string;
  text: string;
  sentAt: number;
  deliveries: BroadcastDelivery[];
};

const LOG_KEY = "heymamaey.broadcastlog.v1";
const MAX_RECORDS = 30;
/** The server keeps receipts for 7 days — older info would be a lie. */
const LOG_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Newest first. Unreadable storage simply means "no history". */
export function loadBroadcastLog(): BroadcastRecord[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const out: BroadcastRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Partial<BroadcastRecord>;
      if (typeof rec.id !== "string" || typeof rec.text !== "string") continue;
      if (typeof rec.sentAt !== "number" || now - rec.sentAt > LOG_MAX_AGE_MS) continue;
      if (!Array.isArray(rec.deliveries)) continue;
      out.push({
        id: rec.id,
        listName: typeof rec.listName === "string" ? rec.listName.slice(0, 40) : "Broadcast",
        text: rec.text.slice(0, 4000),
        sentAt: rec.sentAt,
        deliveries: rec.deliveries
          .filter((d) => !!d && typeof d.spaceId === "string" && typeof d.messageId === "string")
          .slice(0, MAX_RECIPIENTS_PER_LIST),
      });
      if (out.length >= MAX_RECORDS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function saveBroadcastLog(records: BroadcastRecord[]): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(records.slice(0, MAX_RECORDS)));
  } catch {
    /* storage blocked — history just won't survive reloads */
  }
}

/** Remember a fresh send (newest first) and hand back the pruned list. */
export function appendBroadcastRecord(record: BroadcastRecord): BroadcastRecord[] {
  const next = [record, ...loadBroadcastLog().filter((r) => r.id !== record.id)].slice(
    0,
    MAX_RECORDS,
  );
  saveBroadcastLog(next);
  return next;
}

export function makeBroadcastRecord(input: {
  listName: string;
  text: string;
  deliveries: BroadcastDelivery[];
}): BroadcastRecord {
  return {
    id: randomId(),
    listName: input.listName.slice(0, MAX_NAME_LENGTH),
    text: input.text.slice(0, 4000),
    sentAt: Date.now(),
    deliveries: input.deliveries.slice(0, MAX_RECIPIENTS_PER_LIST),
  };
}

/** The log quotes real message text — it dies with the identity. */
export function clearBroadcastLog(): void {
  try {
    localStorage.removeItem(LOG_KEY);
  } catch {
    /* ignore */
  }
}
