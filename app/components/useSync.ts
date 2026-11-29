import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { isNetworkError } from "../../lib/offlineStore";
import {
  enqueue,
  flushOps,
  isConflict,
  newOpId,
  readOutbox,
  writeOutbox,
  type Executor,
  type OpResult,
  type OutboxOp,
} from "../../lib/outbox";
import type { ToastOptions, ToastTone } from "./StateViews";

// Sending an edit now, or later. `run()` tries the database straight away
// when there is a network, and queues the change (lib/outbox.ts) when there
// isn't, or when the request dies on the way. The queue is flushed when the
// connection comes back, when the tab is looked at again, and every 30 seconds
// while anything is waiting. The caller has already shown the change on
// screen; a reload after the flush brings in the server's truth.

const FLUSH_EVERY_MS = 30000;

type NewOp =
  | Omit<Extract<OutboxOp, { kind: "update" }>, "id" | "at">
  | Omit<Extract<OutboxOp, { kind: "insert" }>, "id" | "at">
  | Omit<Extract<OutboxOp, { kind: "rpc" }>, "id" | "at">;

function fail(err: { message?: string } | null | undefined): OpResult {
  return { ok: false, network: isNetworkError(err), message: err?.message || "Failed" };
}

/** The deck's real executor: one Supabase call per change. */
export const supabaseExecutor: Executor = async (op) => {
  if (op.kind === "rpc") {
    const { error } = await supabase.rpc(op.fn, op.args);
    return error ? fail(error) : { ok: true };
  }
  if (op.kind === "insert") {
    const { error } = await supabase.from(op.table).insert(op.payload);
    // Already there: an earlier flush got it in before the network dropped.
    if (error && error.code === "23505") return { ok: true };
    return error ? fail(error) : { ok: true };
  }
  let conflict = false;
  if (op.baseUpdatedAt) {
    const { data, error } = await supabase.from(op.table).select("updated_at").eq("id", op.rowId).maybeSingle();
    if (error) return fail(error);
    conflict = isConflict((data as { updated_at?: string } | null)?.updated_at, op.baseUpdatedAt);
  }
  const { data, error } = await supabase.from(op.table).update(op.payload).eq("id", op.rowId).select("id");
  if (error) return fail(error);
  if (!data || data.length === 0) return { ok: false, network: false, message: "It was deleted, or you can no longer change it." };
  return { ok: true, conflict };
};

export type RunResult = { ok: true; queued: boolean } | { ok: false; message: string };

export function useSync({
  userId,
  online,
  onSynced,
  toast,
}: {
  userId: string | null;
  online: boolean;
  /** Reload after changes reached the server. */
  onSynced: () => void | Promise<void>;
  toast: (msg: string, tone?: ToastTone, options?: ToastOptions) => void;
}) {
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!userId) return setPending(0);
    readOutbox(userId).then((ops) => setPending(ops.length));
  }, [userId]);

  const flush = useCallback(async () => {
    if (!userId || busy.current) return;
    const ops = await readOutbox(userId);
    if (ops.length === 0) return setPending(0);
    busy.current = true;
    setSyncing(true);
    const report = await flushOps(ops, supabaseExecutor);
    // Anything queued while this flush ran is kept, after what's left.
    const latest = await readOutbox(userId);
    const sentOrDropped = new Set([...report.sent, ...report.refused.map((r) => r.op)].map((o) => o.id));
    const keep = latest.filter((o) => !sentOrDropped.has(o.id));
    await writeOutbox(userId, keep);
    setPending(keep.length);
    setSyncing(false);
    busy.current = false;

    if (report.sent.length) {
      toast(
        report.sent.length === 1 ? `Synced: ${report.sent[0].label}` : `Back online: ${report.sent.length} changes synced.`,
        "success",
        { key: "sync" }
      );
    }
    report.conflicts.forEach((op) =>
      toast(`${op.label}: someone else had changed this too. Yours was saved over theirs.`, "warning", { duration: 9000 })
    );
    report.refused.forEach(({ op, message }) => toast(`Couldn't sync "${op.label}": ${message}`, "error"));
    if (report.sent.length || report.refused.length) await onSynced();
  }, [userId, onSynced, toast]);

  const run = useCallback(
    async (op: NewOp): Promise<RunResult> => {
      if (!userId) return { ok: false, message: "Not signed in." };
      const full = { ...op, id: newOpId(), at: new Date().toISOString() } as OutboxOp;
      if (online) {
        // Something already waiting goes first, so changes land in order.
        if (pending > 0) await flush();
        const res = await supabaseExecutor(full);
        if (res.ok === true) {
          if (res.conflict) toast(`${full.label}: someone else had changed this too. Yours was saved over theirs.`, "warning", { duration: 9000 });
          return { ok: true, queued: false };
        }
        const failed = res as { ok: false; network: boolean; message: string };
        if (!failed.network) return { ok: false, message: failed.message };
      }
      const ops = await enqueue(userId, full);
      setPending(ops.length);
      toast(`Saved on this device. It'll sync when you're back online.`, "offline", { key: "queued" });
      return { ok: true, queued: true };
    },
    [userId, online, pending, flush, toast]
  );

  // Back online, looked at again, or every half-minute while waiting.
  useEffect(() => {
    if (online && pending > 0) void flush();
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pending === 0) return;
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void flush();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => navigator.onLine && void flush(), FLUSH_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [pending, flush]);

  return { pending, syncing, run, flush };
}
