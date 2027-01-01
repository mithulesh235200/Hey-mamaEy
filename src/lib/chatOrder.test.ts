import { describe, expect, it } from "vitest";
import { orderChatList, splitPinnedRecent } from "@/lib/chatOrder";
import type { Space } from "@/lib/heymama";

const space = (code: string): Space => ({ id: code, name: code, code, createdAt: 0 });

const prefs = (over: Partial<Parameters<typeof splitPinnedRecent>[1]> = {}) => ({
  pinnedCodes: [],
  favoriteCodes: [],
  archivedCodes: [],
  recents: [],
  ...over,
});

describe("splitPinnedRecent", () => {
  const spaces = ["a", "b", "c", "d"].map(space);

  it("puts favourites first, then pinned, then recents, then the rest", () => {
    const { favorite, pinned, recent, rest } = splitPinnedRecent(
      spaces,
      prefs({ favoriteCodes: ["b"], pinnedCodes: ["c"], recents: [{ code: "d" }] }),
    );
    expect(favorite.map((s) => s.code)).toEqual(["b"]);
    expect(pinned.map((s) => s.code)).toEqual(["c"]);
    expect(recent.map((s) => s.code)).toEqual(["d"]);
    expect(rest.map((s) => s.code)).toEqual(["a"]);
  });

  it("never duplicates a chat across rows (favourite beats pinned)", () => {
    const split = splitPinnedRecent(spaces, prefs({ favoriteCodes: ["a"], pinnedCodes: ["a"] }));
    expect(split.favorite.map((s) => s.code)).toEqual(["a"]);
    expect(split.pinned).toEqual([]);
    const all = [...split.favorite, ...split.pinned, ...split.recent, ...split.rest];
    expect(new Set(all.map((s) => s.code)).size).toBe(all.length);
  });

  it("caps recents at five and skips chats already shown above", () => {
    const recents = ["a", "b", "c", "d", "e", "f", "g"].map((code) => ({ code }));
    const split = splitPinnedRecent(
      ["a", "b", "c", "d", "e", "f", "g"].map(space),
      prefs({ favoriteCodes: ["a"], recents }),
    );
    // "a" is a favourite, so the recent row starts at "b" and still caps at 5.
    expect(split.recent.map((s) => s.code)).toEqual(["b", "c", "d", "e", "f"]);
    expect(split.favorite.map((s) => s.code)).toEqual(["a"]);
  });

  it("ignores recents for chats that are not visible", () => {
    const split = splitPinnedRecent(
      [space("a")],
      prefs({ recents: [{ code: "zz" }, { code: "a" }] }),
    );
    expect(split.recent.map((s) => s.code)).toEqual(["a"]);
    expect(split.rest).toEqual([]);
  });
});

describe("orderChatList", () => {
  const spaces = ["a", "b", "c"].map(space);

  it("drops hidden (Chat-Locked) and archived chats", () => {
    const ordered = orderChatList(spaces, prefs({ archivedCodes: ["b"] }), ["c"]);
    expect(ordered.map((s) => s.code)).toEqual(["a"]);
  });

  it("walks favourite → pinned → recent → rest in one flat list", () => {
    const ordered = orderChatList(
      spaces,
      prefs({ favoriteCodes: ["c"], pinnedCodes: ["b"], recents: [{ code: "a" }] }),
    );
    expect(ordered.map((s) => s.code)).toEqual(["c", "b", "a"]);
  });
});
