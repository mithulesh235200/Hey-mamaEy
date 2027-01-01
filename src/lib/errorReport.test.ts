import { afterEach, describe, expect, it } from "vitest";
import {
  buildDiagnostics,
  clearErrorEntries,
  getErrorEntries,
  hasErrorEntries,
  installErrorReporting,
  recordError,
} from "@/lib/errorReport";

afterEach(() => clearErrorEntries());

describe("recordError", () => {
  it("captures an Error with name, message and stack", () => {
    recordError("error", new TypeError("boom"));
    const [entry] = getErrorEntries();
    expect(entry).toBeDefined();
    if (!entry) return;
    expect(entry.kind).toBe("error");
    expect(entry.message).toBe("TypeError: boom");
    expect(entry.stack).toBeTruthy();
    expect(entry.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("captures plain strings and non-error values", () => {
    recordError("rejection", "string reason");
    recordError("rejection", { code: 42 });
    expect(getErrorEntries().map((e) => e.message)).toEqual(["string reason", '{"code":42}']);
  });

  it("never throws on circular payloads", () => {
    const circular: Record<string, unknown> = {};
    circular["self"] = circular;
    expect(() => recordError("error", circular)).not.toThrow();
    expect(getErrorEntries()).toHaveLength(1);
  });

  it("stays bounded at 20 entries (oldest dropped)", () => {
    for (let i = 0; i < 30; i++) recordError("error", `err-${i}`);
    const entries = getErrorEntries();
    expect(entries).toHaveLength(20);
    expect(entries[0]?.message).toBe("err-10");
    expect(entries[19]?.message).toBe("err-29");
  });

  it("hasErrorEntries flips and clearErrorEntries empties", () => {
    expect(hasErrorEntries()).toBe(false);
    recordError("error", "x");
    expect(hasErrorEntries()).toBe(true);
    clearErrorEntries();
    expect(hasErrorEntries()).toBe(false);
  });
});

describe("buildDiagnostics", () => {
  it("reports environment first, then every captured error", () => {
    recordError("error", new Error("first"));
    const report = buildDiagnostics();
    const lines = report.split("\n");
    expect(lines[0]).toBe("HeyMamaEy diagnostics");
    expect(report).toContain("errors: 1");
    expect(report).toContain("Error: first");
    // environment fields come before the error list
    expect(report.indexOf("url:")).toBeLessThan(report.indexOf("Error: first"));
  });

  it("stays usable with an empty buffer", () => {
    const report = buildDiagnostics();
    expect(report).toContain("errors: 0");
    expect(report).not.toContain("\n- [");
  });
});

describe("installErrorReporting", () => {
  it("returns a no-op cleanup outside the browser (Node)", () => {
    const uninstall = installErrorReporting();
    expect(typeof uninstall).toBe("function");
    expect(() => uninstall()).not.toThrow();
  });
});
