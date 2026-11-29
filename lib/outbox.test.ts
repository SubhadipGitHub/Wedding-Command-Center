import { describe, expect, it } from "vitest";
import { flushOps, isConflict, type Executor, type OutboxOp } from "./outbox";
import { isNetworkError } from "./offlineStore";

const op = (id: string): OutboxOp => ({ id, at: "2026-12-10T00:00:00Z", label: id, kind: "update", table: "tasks", rowId: id, payload: { status: "done" } });

describe("flushing the outbox", () => {
  it("sends in order and reports conflicts", async () => {
    const seen: string[] = [];
    const exec: Executor = async (o) => {
      seen.push(o.id);
      return o.id === "b" ? { ok: true, conflict: true } : { ok: true };
    };
    const r = await flushOps([op("a"), op("b"), op("c")], exec);
    expect(seen).toEqual(["a", "b", "c"]);
    expect(r.sent.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(r.conflicts.map((o) => o.id)).toEqual(["b"]);
    expect(r.remaining).toEqual([]);
  });

  it("stops at a network failure and keeps the rest, in order", async () => {
    const exec: Executor = async (o) => (o.id === "b" ? { ok: false, network: true, message: "Failed to fetch" } : { ok: true });
    const r = await flushOps([op("a"), op("b"), op("c")], exec);
    expect(r.sent.map((o) => o.id)).toEqual(["a"]);
    expect(r.remaining.map((o) => o.id)).toEqual(["b", "c"]);
  });

  it("drops a refused change with its reason, and carries on", async () => {
    const exec: Executor = async (o) => (o.id === "a" ? { ok: false, network: false, message: "row-level security" } : { ok: true });
    const r = await flushOps([op("a"), op("b")], exec);
    expect(r.refused).toEqual([{ op: op("a"), message: "row-level security" }]);
    expect(r.sent.map((o) => o.id)).toEqual(["b"]);
  });

  it("treats a thrown fetch failure as no network", async () => {
    const exec: Executor = async () => {
      throw new TypeError("Failed to fetch");
    };
    const r = await flushOps([op("a")], exec);
    expect(r.remaining).toHaveLength(1);
  });
});

describe("conflicts and network errors", () => {
  it("is a conflict only when the server's copy is newer than the one edited", () => {
    expect(isConflict("2026-12-10T10:05:00Z", "2026-12-10T10:00:00Z")).toBe(true);
    expect(isConflict("2026-12-10T10:00:00.400Z", "2026-12-10T10:00:00Z")).toBe(false);
    expect(isConflict(null, "2026-12-10T10:00:00Z")).toBe(false);
    expect(isConflict("2026-12-10T10:00:00Z", undefined)).toBe(false);
  });

  it("tells no network from the server saying no", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "NetworkError when attempting to fetch resource." })).toBe(true);
    expect(isNetworkError({ name: "TimeoutError", message: "x" })).toBe(true);
    expect(isNetworkError({ message: "new row violates row-level security policy" })).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});
