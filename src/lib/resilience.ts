/**
 * Network resilience primitives — the boring kind that keeps an app alive:
 *
 *   TIMEOUT             no request hangs forever;
 *   RETRIES             one transient blip never fails an action;
 *   EXPONENTIAL BACKOFF retries wait out the problem (doubling + jitter)
 *                       instead of hammering a struggling server;
 *   CIRCUIT BREAKER     after repeated failures we FAIL FAST for a while
 *                       instead of piling more requests onto a dead endpoint,
 *                       then let ONE probe through to recover.
 *
 * Pure module: no window/document access, so it runs in client code AND in
 * TanStack server functions alike.
 */

export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutError";
  }
}

export class CircuitOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CircuitOpenError";
  }
}

/**
 * True only for transport-level failures (offline, DNS, reset, timeout) —
 * the class of error where RETRYING can plausibly succeed. A server that
 * actually ANSWERED (validation, rate limit, SQL error) has said its piece;
 * repeating the request just adds load.
 */
export function isNetworkError(err: unknown): boolean {
  if (err instanceof TimeoutError) return true;
  if (err instanceof CircuitOpenError) return false;
  if (!(err instanceof Error)) return false;
  // PostgrestError and friends carry a SQLSTATE `code` — the server replied.
  if (typeof (err as { code?: unknown }).code === "string") return false;
  if (err.name === "AbortError" || err.name === "TypeError") return true;
  return /fetch|network|timeout|econn|enotfound|epipe|socket|offline|und_err/i.test(err.message);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Bound `work` by `ms`. Loses → TimeoutError (the underlying promise keeps
 * running — it just no longer matters to the caller — and its late failure
 * is swallowed so it can never surface as an unhandled rejection).
 */
export async function withTimeout<T>(
  work: Promise<T> | (() => Promise<T>),
  ms: number,
): Promise<T> {
  const promise = typeof work === "function" ? work() : work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  const guarded = promise.then(
    (value) => value,
    (err: unknown) => {
      if (expired) return undefined as T; // race already decided — ignore
      throw err;
    },
  );
  try {
    return await Promise.race([
      guarded,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(new TimeoutError(`timed out after ${ms}ms`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export type RetryOptions = {
  /** Extra attempts after the first (default 1). */
  retries?: number;
  /** First backoff delay in ms (default 400). */
  baseMs?: number;
  /** Backoff cap in ms (default 4000). */
  maxMs?: number;
};

/**
 * Retry transport failures with exponential backoff + jitter:
 * ~400 → ~800 → ~1600 … capped, and randomly spread so a crowd of clients
 * never retries in lockstep. Non-transport errors are rethrown at once.
 */
export async function withRetry<T>(
  work: (attempt: number) => Promise<T>,
  opts: RetryOptions = {},
): Promise<T> {
  const retries = opts.retries ?? 1;
  const baseMs = opts.baseMs ?? 400;
  const maxMs = opts.maxMs ?? 4000;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) {
      const backoff = Math.min(maxMs, baseMs * 2 ** (attempt - 1));
      // Half fixed, half random: bounded wait, no thundering herd.
      await sleep(backoff / 2 + Math.random() * (backoff / 2));
    }
    try {
      return await work(attempt);
    } catch (err) {
      lastError = err;
      if (!isNetworkError(err)) throw err;
    }
  }
  throw lastError;
}

/**
 * CLOSED → OPEN → HALF-OPEN (implicit) → CLOSED.
 *
 * `threshold` consecutive failures open the circuit for `resetMs`; while
 * open, `check()` throws CircuitOpenError BEFORE any I/O (fail fast). After
 * the window, the next call is a probe: success closes the circuit, failure
 * re-opens it for another window.
 */
export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;

  constructor(
    private readonly threshold = 4,
    private readonly resetMs = 15_000,
  ) {}

  private isOpen(now: number): boolean {
    return this.failures >= this.threshold && now - this.openedAt < this.resetMs;
  }

  /** Throws while the circuit is open — no request leaves the building. */
  check(): void {
    if (this.isOpen(Date.now())) {
      throw new CircuitOpenError("circuit breaker open — failing fast");
    }
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = 0;
  }

  recordFailure(): void {
    this.failures += 1;
    // Re-arm the window whenever we're at/over the threshold (this is also
    // the half-open probe failing, which must keep us open a while longer).
    if (this.failures >= this.threshold) this.openedAt = Date.now();
  }

  /** check() → work() → success/failure accounting, in one call. */
  async run<T>(work: () => Promise<T>): Promise<T> {
    this.check();
    try {
      const result = await work();
      this.recordSuccess();
      return result;
    } catch (err) {
      // A tripped circuit (thrown by check in a NESTED call) is not a new
      // failure — only real attempts count.
      if (!(err instanceof CircuitOpenError)) this.recordFailure();
      throw err;
    }
  }
}
