// Edits made without signal, waiting to be sent.
//
// When the deck can't reach the server, a change the family makes — ticking
// a task off, adding a task, editing a guest — is applied on screen at once and
// written here instead. When the connection comes back, the queue is sent in
// the order it was made. Three outcomes per change:
//
//   sent        it reached the database.
//   conflict    it reached the database, but someone else had changed the same
//               row after this person last saw it. Last write wins (theirs is
//               overwritten), and the person is told whose they replaced.
//   refused     the database said no (permissions, a check, a room that's
//               full): dropped from the queue, with the reason, so one bad
//               change can't block the rest forever.
//
// A network failure part-way stops the flush; the rest waits for next time.
//
// The flush itself is a pure function of an executor, so it is tested without
// a server (lib/outbox.test.ts).

import { idbGet, idbSet, isNetworkError } from "./offlineStore";

export type OutboxOp =
  | {
      id: string;
      at: string;
      /** What the person did, in words: "Ticked off Book the priest". */
      label: string;
      kind: "update";
      table: string;
      rowId: string;
      payload: Record<string, unknown>;
      /** The row's updated_at when this person last saw it, for conflicts. */
      baseUpdatedAt?: string | null;
    }
  | { id: string; at: string; label: string; kind: "insert"; table: string; payload: Record<string, unknown> & { id: string } }
  | { id: string; at: string; label: string; kind: "rpc"; fn: string; args: Record<string, unknown> };

export type OpResult = { ok: true; conflict?: boolean } | { ok: false; network: boolean; message: string };

/** How one change is sent. The deck's real one is `supabaseExecutor`. */
export type Executor = (op: OutboxOp) => Promise<OpResult>;

export type FlushReport = {
  sent: OutboxOp[];
  conflicts: OutboxOp[];
  refused: { op: OutboxOp; message: string }[];
  /** Still waiting: the network went away part-way. */
  remaining: OutboxOp[];
};

/** Send the queue in order; stop at the first network failure. */
export async function flushOps(ops: OutboxOp[], exec: Executor): Promise<FlushReport> {
  const report: FlushReport = { sent: [], conflicts: [], refused: [], remaining: [] };
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    let res: OpResult;
    try {
      res = await exec(op);
    } catch (err) {
      res = { ok: false, network: isNetworkError(err), message: (err as Error)?.message || "Failed" };
    }
    if (res.ok === true) {
      report.sent.push(op);
      if (res.conflict) report.conflicts.push(op);
      continue;
    }
    const failed = res as { ok: false; network: boolean; message: string };
    if (failed.network) {
      report.remaining = ops.slice(i);
      break;
    }
    report.refused.push({ op, message: failed.message });
  }
  return report;
}

/** Is the server's copy newer than the one this edit was made against? */
export function isConflict(serverUpdatedAt: string | null | undefined, baseUpdatedAt: string | null | undefined): boolean {
  if (!serverUpdatedAt || !baseUpdatedAt) return false;
  return Date.parse(serverUpdatedAt) > Date.parse(baseUpdatedAt) + 1000; // a second's slack for clock rounding
}

// ---- storage -------------------------------------------------------------

const key = (userId: string) => `outbox:${userId}`;

export async function readOutbox(userId: string): Promise<OutboxOp[]> {
  return (await idbGet<OutboxOp[]>(key(userId))) || [];
}

export async function writeOutbox(userId: string, ops: OutboxOp[]): Promise<void> {
  await idbSet(key(userId), ops);
}

export async function enqueue(userId: string, op: OutboxOp): Promise<OutboxOp[]> {
  const ops = [...(await readOutbox(userId)), op];
  await writeOutbox(userId, ops);
  return ops;
}

export function newOpId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `op-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
