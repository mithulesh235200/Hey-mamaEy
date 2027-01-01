import { describe, expect, it } from "vitest";
import {
  MEET_TOPICS,
  interestLabel,
  matchBadge,
  medianWaitMs,
  pickIcebreakers,
  sharedInterests,
  splitInterests,
} from "@/lib/meet";

describe("splitInterests", () => {
  it("trims, de-dupes and drops empties", () => {
    expect(splitInterests(" music , games ,,music ")).toEqual(["music", "games"]);
  });

  it("handles the wildcard and garbage", () => {
    expect(splitInterests("random")).toEqual(["random"]);
    expect(splitInterests("")).toEqual([]);
    expect(splitInterests(" , , ")).toEqual([]);
  });
});

describe("sharedInterests", () => {
  it("returns the overlap regardless of order", () => {
    expect(sharedInterests("music,games,movies", "movies,music")).toEqual(["music", "movies"]);
  });

  it("returns nothing when the lists are disjoint", () => {
    expect(sharedInterests("music", "games")).toEqual([]);
  });

  it("sees the wildcard as shared only when both picked it", () => {
    expect(sharedInterests("random", "random")).toEqual(["random"]);
    expect(sharedInterests("random", "music")).toEqual([]);
  });
});

describe("interestLabel", () => {
  it("decorates known tags with emoji + label", () => {
    expect(interestLabel("music")).toBe("🎵 Music");
    expect(interestLabel("random")).toBe("🎲 Anything");
  });

  it("capitalises unknown custom tags instead of dropping them", () => {
    expect(interestLabel("kpop")).toBe("Kpop");
  });

  it("covers every declared topic", () => {
    for (const topic of MEET_TOPICS) {
      expect(interestLabel(topic.id)).toContain(topic.label);
    }
  });
});

describe("matchBadge", () => {
  it("leads with the shared tags", () => {
    expect(matchBadge("music,games", "games,music")).toBe("You both like 🎵 Music + 🎮 Games");
  });

  it("caps the shared list at two tags", () => {
    expect(matchBadge("music,games,movies", "movies,games,music")).toBe(
      "You both like 🎵 Music + 🎮 Games",
    );
  });

  it("names a single shared tag", () => {
    expect(matchBadge("music", "music,random")).toBe("You both like 🎵 Music");
  });

  it("handles wildcard-vs-wildcard", () => {
    expect(matchBadge("random", "random")).toBe("Both of you are open to anything 🎲");
  });

  it("explains when THEY are the wildcard", () => {
    expect(matchBadge("music", "random")).toBe(
      "They're up for anything 🎲 — you're here for 🎵 Music",
    );
  });

  it("explains when I am the wildcard", () => {
    expect(matchBadge("random", "cricket")).toBe("They're here for 🏏 Cricket");
  });

  it("falls back to a friendly generic for a zero-overlap oddball", () => {
    expect(matchBadge("music", "games")).toBe("You're here for something good — say hi!");
  });
});

describe("pickIcebreakers", () => {
  it("always returns exactly three prompts", () => {
    expect(pickIcebreakers(["music"])).toHaveLength(3);
    expect(pickIcebreakers(["random"])).toHaveLength(3);
    expect(pickIcebreakers([])).toHaveLength(3);
  });

  it("prioritises the shared tags over the generic pool", () => {
    const prompts = pickIcebreakers(["cricket"]);
    // Two from the shared tag first…
    expect(prompts[0]).toContain("root for");
    expect(prompts[1]).toContain("ever watched");
    // …and any generic fill comes LAST, never ahead of shared prompts.
    const firstGeneric = prompts.findIndex((p) => p.includes("mind today"));
    if (firstGeneric !== -1) expect(firstGeneric).toBeGreaterThan(1);
  });

  it("mixes a second shared tag into the three", () => {
    const prompts = pickIcebreakers(["cricket", "coding"]);
    expect(prompts.some((p) => p.includes("building"))).toBe(true);
  });

  it("never repeats a prompt", () => {
    const prompts = pickIcebreakers(["random", "random"]);
    expect(new Set(prompts).size).toBe(prompts.length);
  });

  it("is deterministic for the same interests", () => {
    expect(pickIcebreakers(["music", "movies"])).toEqual(pickIcebreakers(["music", "movies"]));
  });
});

describe("medianWaitMs", () => {
  it("needs at least three samples to be honest", () => {
    expect(medianWaitMs([])).toBeNull();
    expect(medianWaitMs([5000])).toBeNull();
    expect(medianWaitMs([5000, 7000])).toBeNull();
  });

  it("returns the middle sample", () => {
    expect(medianWaitMs([9000, 3000, 5000])).toBe(5000);
    expect(medianWaitMs([1000, 2000, 3000, 4000, 5000])).toBe(3000);
  });

  it("ignores nonsense samples", () => {
    expect(medianWaitMs([Number.NaN, 4000, 4000, 4000])).toBe(4000);
    expect(medianWaitMs([Number.NaN, Number.POSITIVE_INFINITY, -5])).toBeNull();
  });
});
