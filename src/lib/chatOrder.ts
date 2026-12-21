/**
 * The canonical chat-list order — favourites first, then pinned, then up
 * to five recently opened, then everything else. Shared by the Sidebar
 * (so chips/counts and rendering agree) and the Alt+↑/↓ chat switcher, so
 * the keyboard walks the exact same list the user sees.
 */

import type { Space } from "@/lib/heymama";

/** The slice of chat preferences this ordering needs (heymama's State fits). */
interface ChatListPrefs {
  pinnedCodes: string[];
  favoriteCodes: string[];
  archivedCodes: string[];
  /** Newest first; capped by {@link RECENT_SHOWN}. */
  recents: ReadonlyArray<{ code: string }>;
}

/** How many "recently opened" chats sit between the pins and the rest. */
const RECENT_SHOWN = 5;

interface SplitChats {
  favorite: Space[];
  pinned: Space[];
  recent: Space[];
  rest: Space[];
}

/**
 * Split already-filtered spaces into the four rows the sidebar renders.
 * `visibleSpaces` is expected to have hidden (locked) and archived chats
 * removed by the caller, matching what is actually on screen.
 */
export function splitPinnedRecent(
  visibleSpaces: readonly Space[],
  prefs: ChatListPrefs,
): SplitChats {
  const favoriteSet = new Set(prefs.favoriteCodes);
  const favorite = visibleSpaces.filter((s) => favoriteSet.has(s.code));
  const taken = new Set(favorite.map((s) => s.code));
  const pinnedSet = new Set(prefs.pinnedCodes);
  const pinned = visibleSpaces.filter((s) => pinnedSet.has(s.code) && !taken.has(s.code));
  for (const s of pinned) taken.add(s.code);
  const recent: Space[] = [];
  for (const entry of prefs.recents) {
    if (recent.length >= RECENT_SHOWN) break;
    if (taken.has(entry.code)) continue;
    const match = visibleSpaces.find((s) => s.code === entry.code);
    if (!match) continue;
    recent.push(match);
    taken.add(match.code);
  }
  const rest = visibleSpaces.filter((s) => !taken.has(s.code));
  return { favorite, pinned, recent, rest };
}

/**
 * Full ordered walk of every reachable chat: drops chats hidden by an
 * unresolved Chat Lock and archived ones, then applies {@link splitPinnedRecent}.
 * Used by the Alt+↑/↓ switcher — unlike the sidebar it ignores the active
 * filter chip, so the shortcut always has somewhere to go.
 */
export function orderChatList(
  spaces: readonly Space[],
  prefs: ChatListPrefs,
  hiddenCodes: ReadonlyArray<string> = [],
): Space[] {
  const hidden = new Set(hiddenCodes);
  const archived = new Set(prefs.archivedCodes);
  const reachable = spaces.filter((s) => !hidden.has(s.code) && !archived.has(s.code));
  const { favorite, pinned, recent, rest } = splitPinnedRecent(reachable, prefs);
  return [...favorite, ...pinned, ...recent, ...rest];
}
