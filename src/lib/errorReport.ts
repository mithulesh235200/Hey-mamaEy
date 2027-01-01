// Client-side error reporting. There is no telemetry backend — nothing
// leaves the device — but nothing is silently lost either: uncaught errors
// and unhandled promise rejections land in a bounded ring buffer with
// enough context to paste into a bug report. Settings → Help surfaces the
// buffer as "Copy diagnostics".

export type ErrorEntry = {
  /** ISO timestamp of the event. */
  at: string;
  kind: "error" | "rejection";
  message: string;
  stack?: string;
};

/** Bounded so a crash loop can't grow memory without limit. */
const MAX_ENTRIES = 20;
const entries: ErrorEntry[] = [];

function describe(value: unknown): { message: string; stack?: string } {
  if (value instanceof Error) {
    return {
      message: `${value.name}: ${value.message}`,
      ...(value.stack ? { stack: value.stack } : {}),
    };
  }
  if (typeof value === "string") return { message: value };
  try {
    return { message: JSON.stringify(value) ?? String(value) };
  } catch {
    // Circular / BigInt payloads: String() is the best available echo.
    return { message: String(value) };
  }
}

/** Record one event (exported for tests and for deliberate app-level reports). */
export function recordError(kind: ErrorEntry["kind"], value: unknown): void {
  const { message, stack } = describe(value);
  entries.push({ at: new Date().toISOString(), kind, message, ...(stack ? { stack } : {}) });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
}

/** Oldest-first snapshot of what has been captured this session. */
export function getErrorEntries(): readonly ErrorEntry[] {
  return entries;
}

export function hasErrorEntries(): boolean {
  return entries.length > 0;
}

/** Drop everything (tests; a future "clear" affordance). */
export function clearErrorEntries(): void {
  entries.length = 0;
}

/**
 * Everything a bug report needs: environment first, then the recent
 * errors oldest-first. Guards for non-browser contexts so tests can call
 * it under Node.
 */
export function buildDiagnostics(): string {
  const lines = [
    "HeyMamaEy diagnostics",
    `time: ${new Date().toISOString()}`,
    `url: ${typeof location === "undefined" ? "-" : location.href}`,
    `ua: ${typeof navigator === "undefined" ? "-" : navigator.userAgent}`,
    `lang: ${typeof document === "undefined" ? "-" : document.documentElement.lang || "-"}`,
    `errors: ${entries.length}`,
  ];
  for (const entry of entries) {
    lines.push(`- [${entry.at}] ${entry.kind}: ${entry.message}`);
    if (entry.stack) lines.push(`  ${entry.stack.replace(/\n/g, "\n  ")}`);
  }
  return lines.join("\n");
}

let installed = false;

/**
 * Hook the two browser channels that otherwise die in the console:
 * window "error" (uncaught exceptions) and "unhandledrejection".
 * Resource load failures (img/script) carry no `event.error` and are
 * already handled per-element, so they are ignored here.
 * Idempotent — returns a cleanup that uninstalls (StrictMode-safe).
 */
export function installErrorReporting(): () => void {
  if (typeof window === "undefined" || installed) return () => {};
  installed = true;
  const onError = (event: ErrorEvent) => {
    if (event.error) recordError("error", event.error);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    recordError("rejection", event.reason);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    installed = false;
  };
}
