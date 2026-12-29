/**
 * One Simulation run per input (shared-simulation-run.ts): a finished run is read back, identical
 * requests in flight share one pool run, a caller that leaves stops waiting alone, and the last
 * one to leave cancels the run.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Db } from "@/lib/db";
import type {
  MonteCarloInput,
  MonteCarloResult,
} from "@/lib/pure/simulation/monte-carlo.types";
import {
  peekSimulation,
  sharedSimulation,
  simulationProgress,
} from "@/server/services/simulation/shared-simulation-run";

/** Each pool run asked for, with a way to finish it; and each cache row written. */
const pool = vi.hoisted(() => ({
  runs: [] as {
    seed: number;
    runId: string | undefined;
    signal: AbortSignal | undefined;
    finish: (result: unknown) => void;
  }[],
  cached: [] as {
    db: Db;
    inputHash: string;
    result: unknown;
    seed: number | null;
  }[],
}));

vi.mock(
  "@/server/services/simulation/monte-carlo-worker-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getMonteCarloProgress: (runId: string) =>
      pool.runs.some((run) => run.runId === runId)
        ? { done: 200, total: 1000 }
        : null,
    runMonteCarloOffThread: (
      input: MonteCarloInput,
      options: { runId?: string; signal?: AbortSignal },
    ) =>
      new Promise((resolve) =>
        pool.runs.push({
          seed: input.seed,
          runId: options.runId,
          signal: options.signal,
          finish: resolve,
        }),
      ),
  }),
);
vi.mock("@/server/services/projection/projection-cache", () => ({
  hashEngineInput: (kind: string, input: unknown) =>
    `${kind}:${JSON.stringify(input)}`,
  readProjectionCache: async (db: Db, inputHash: string) => {
    const row = pool.cached.find(
      (r) => r.db === db && r.inputHash === inputHash,
    );
    return row
      ? { result: row.result, seed: row.seed, computedAt: new Date(0) }
      : null;
  },
  writeProjectionCache: async (
    db: Db,
    inputHash: string,
    result: unknown,
    seed: number | null,
  ) => {
    pool.cached.push({ db, inputHash, result, seed });
  },
}));

// Stand-ins: the mocked pool and cache never read them.
const db = {} as Db;
const input = (numTrials = 1000) =>
  ({ numTrials, seed: 42 }) as MonteCarloInput;
const result = { successRate: 0.9 } as MonteCarloResult;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  pool.runs = [];
  pool.cached = [];
});

describe("sharedSimulation", () => {
  it("runs once for identical requests in flight, and each caller caches it through its own db", async () => {
    const otherDb = {} as Db;
    const first = sharedSimulation({ db }, input());
    const second = sharedSimulation({ db: otherDb }, input());
    await settle();
    expect(pool.runs).toHaveLength(1);
    pool.runs[0]!.finish(result);
    const [a, b] = await Promise.all([first, second]);
    expect(a).toStrictEqual(b);
    expect(a).toMatchObject({ result });
    expect(pool.cached[0]!.db).toBe(db);
    expect(pool.cached[1]!.db).toBe(otherDb);
    expect(pool.cached.map(({ seed }) => seed)).toEqual([42, 42]);
    expect(pool.cached[0]!.inputHash).toBe(pool.cached[1]!.inputHash);
  });

  it("reads a finished run back, and starts one for another input", async () => {
    const first = sharedSimulation({ db }, input());
    await settle();
    pool.runs[0]!.finish(result);
    await first;
    expect((await sharedSimulation({ db }, input())).result).toBe(result);
    expect(pool.runs).toHaveLength(1);
    void sharedSimulation({ db }, input(2500));
    await settle();
    expect(pool.runs).toHaveLength(2);
  });

  it("lets one caller leave while another still waits, and cancels the run when the last leaves", async () => {
    const leaving = new AbortController();
    const staying = new AbortController();
    const left = sharedSimulation({ db, signal: leaving.signal }, input());
    const kept = sharedSimulation({ db, signal: staying.signal }, input());
    await settle();
    leaving.abort();
    await expect(left).rejects.toMatchObject({ code: "CLIENT_CLOSED_REQUEST" });
    expect(pool.runs[0]!.signal!.aborted).toBe(false);

    staying.abort();
    await expect(kept).rejects.toMatchObject({ code: "CLIENT_CLOSED_REQUEST" });
    expect(pool.runs[0]!.signal!.aborted).toBe(true);
    // A new request after the cancel starts its own run.
    void sharedSimulation({ db }, input());
    await settle();
    expect(pool.runs).toHaveLength(2);
  });
});

describe("simulationProgress", () => {
  it("follows a run another caller started, under the joining caller's own id", async () => {
    void sharedSimulation({ db }, input(5000));
    void sharedSimulation({ db }, input(5000), "page-run");
    await settle();
    expect(pool.runs).toHaveLength(1);
    expect(simulationProgress("page-run")).toEqual({ done: 200, total: 1000 });
    expect(simulationProgress("another")).toBeNull();
  });
});

describe("peekSimulation", () => {
  it("never starts a run", async () => {
    expect(await peekSimulation(db, input())).toBeNull();
    expect(pool.runs).toHaveLength(0);
  });
});
