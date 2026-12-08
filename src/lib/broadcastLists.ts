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
