import { describe, expect, it } from "vitest";
import { normalizeSpaceCode } from "@/lib/spaceCode";

describe("normalizeSpaceCode", () => {
  it("formats the 12-char token as XXXX-XXXX-XXXX", () => {
    expect(normalizeSpaceCode("abcd-efgh-ijkl")).toBe("ABCD-EFGH-IJKL");
    expect(normalizeSpaceCode("abcdefghijkl")).toBe("ABCD-EFGH-IJKL");
  });

  it("uppercases and strips stray separators/whitespace", () => {
    expect(normalizeSpaceCode("  abcd efgh ijkl ")).toBe("ABCD-EFGH-IJKL");
    expect(normalizeSpaceCode("AbCd_EfGh_IjKl")).toBe("ABCD-EFGH-IJKL");
  });

  it("keeps legacy numeric formats joinable", () => {
    expect(normalizeSpaceCode("123456")).toBe("123-456");
    expect(normalizeSpaceCode("12345678")).toBe("1234-5678");
    expect(normalizeSpaceCode("123-456")).toBe("123-456");
  });

  it("rejects a pure-numeric 12-char string (never an issued format)", () => {
    expect(normalizeSpaceCode("123456789012")).toBeNull();
  });

  it("rejects wrong lengths and unusable characters", () => {
    expect(normalizeSpaceCode("abc")).toBeNull();
    expect(normalizeSpaceCode("")).toBeNull();
    expect(normalizeSpaceCode("abcd-efgh-ijk!")).toBeNull();
  });
});
