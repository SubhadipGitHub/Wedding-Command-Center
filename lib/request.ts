// Deadlines for requests that would otherwise hang forever.
//
// Every screen in this app is a live view of a Supabase table, and every one of
// them used to have the same failure: a request that never comes back leaves a
// spinner turning until the reader gives up and reloads. A phone on one bar, a
// captive portal that swallows the connection, a laptop resuming from sleep —
// none of them produce an error, they produce silence. `navigator.onLine`
// (see `lib/useOnline.ts`) does not catch any of them, because the network
// interface is up; it is the route beyond it that is gone.
//
// So there are two thresholds rather than one. Past the first we say the
// network is slow and keep waiting, because most slow requests do arrive. Past
// the second we stop waiting and offer to try again, because by then the
// honest thing to say is that we don't know.
//
// What this is NOT: a cancel. The Supabase client returns a thenable that
// resolves with `{ data, error }` rather than an abortable `fetch`, so there is
// no signal to pass it. `withTimeout` races the promise against a timer — the
// underlying request keeps going and its result is discarded. That is fine for
// reads, which are what this is used on: a late-arriving SELECT that nobody is
// listening to costs nothing. Do not reach for it to make a write "safe"; a
// timed-out INSERT may well have been applied.

/** How long before we admit the network is being slow, in ms. */
export const SLOW_MS = 4000;

/** How long before we stop waiting altogether, in ms. */
export const TIMEOUT_MS = 20000;

/**
 * Thrown by `withTimeout` when the deadline passes. A named class rather than a
 * string match so a caller can tell "we gave up waiting" apart from "the server
 * said no", and word the two differently — those are different problems and
 * only one of them is worth a Try again button.
 */
export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Timed out after ${Math.round(ms / 1000)}s`);
    this.name = "TimeoutError";
  }
}

export function isTimeout(err: unknown): boolean {
  return err instanceof TimeoutError || (err as { name?: string })?.name === "TimeoutError";
}

/**
 * Resolve with `work`, or reject with `TimeoutError` once `ms` has passed.
 *
 * The timer is always cleared, including on the happy path — an uncleared
 * `setTimeout` per request would keep a phone's radio and the React tree alive
 * for twenty seconds after a screen the reader has already left.
 */
export function withTimeout<T>(work: PromiseLike<T>, ms: number = TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([Promise.resolve(work), deadline]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}

/**
 * Calls `onSlow` once if the work is still running after `ms`, and returns a
 * cleanup to call when it finishes. Kept separate from `withTimeout` because
 * the two answer different questions — "should I reassure them?" and "should I
 * give up?" — and a caller often wants the first without the second.
 *
 *   const stop = slowAfter(() => setSlow(true));
 *   try { ...await... } finally { stop(); setSlow(false); }
 */
export function slowAfter(onSlow: () => void, ms: number = SLOW_MS): () => void {
  const timer = setTimeout(onSlow, ms);
  return () => clearTimeout(timer);
}

/**
 * What to put in front of a reader when a request fails.
 *
 * Postgres and PostgREST explain themselves to developers, not to the family
 * running a wedding. The three cases below are the ones a reader can actually
 * do something about; everything else falls through to the original message,
 * which is at least specific. Access-control refusals are deliberately NOT
 * handled here — `describeAccessError` in `lib/eventAccess.ts` already owns
 * those and knows the reader's role, which this does not.
 */
export function describeNetworkError(err: unknown, online: boolean): string {
  if (!online) {
    return "You're offline. This will work again as soon as you're back on the network.";
  }
  if (isTimeout(err)) {
    return "The server is taking too long to answer. Your connection may be weak — try again in a moment.";
  }
  const message = (err as { message?: string })?.message || String(err ?? "");
  // What `fetch` throws when it cannot reach the host at all: a captive portal,
  // DNS that won't resolve, the project paused. The browser's own wording
  // ("Failed to fetch") tells the reader nothing.
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return "We couldn't reach the server. Check your connection and try again.";
  }
  return message;
}
