/**
 * One Simulation run per input, wherever its rate shows: a finished run is read from the
 * projection cache, a run already going is joined, and only a new input starts one. Each caller
 * can stop waiting on its own, and the run's trials stop once no caller waits.
 */
import type { Db } from "@/lib/db";
import type {
  MonteCarloInput,
  MonteCarloResult,
} from "@/lib/pure/simulation/monte-carlo.types";
import {
  callerLeft,
  getMonteCarloProgress,
  runMonteCarloOffThread,
} from "@/server/services/simulation/monte-carlo-worker-client";
import {
  hashEngineInput,
  readProjectionCache,
  writeProjectionCache,
} from "@/server/services/projection/projection-cache";
import { writeStamp } from "@/lib/utils/clock";

type FinishedRun = { result: MonteCarloResult; computedAt: Date };
type SharedRun = {
  promise: Promise<FinishedRun>;
  waiting: number;
  controller: AbortController;
  /** The ids its callers poll its progress under. */
  runIds: Set<string>;
};

/** Runs in flight, by projection-cache key. */
const running = new Map<string, SharedRun>();

function startShared(
  key: string,
  start: (signal: AbortSignal) => Promise<FinishedRun>,
) {
  const controller = new AbortController();
  const shared: SharedRun = {
    promise: start(controller.signal),
    waiting: 0,
    controller,
    runIds: new Set(),
  };
  running.set(key, shared);
  const done = () => {
    if (running.get(key) === shared) running.delete(key);
  };
  shared.promise.then(done, done);
  return shared;
}

/** Waits on `shared` until it settles or `signal` aborts; the last caller to leave cancels it. */
function wait(key: string, shared: SharedRun, signal: AbortSignal | undefined) {
  shared.waiting += 1;
  return new Promise<FinishedRun>((resolve, reject) => {
    const leave = () => {
      shared.waiting -= 1;
      if (shared.waiting === 0) {
        if (running.get(key) === shared) running.delete(key);
        shared.controller.abort(signal?.reason);
      }
      reject(callerLeft(signal?.reason));
    };
    if (signal?.aborted) return leave();
    signal?.addEventListener("abort", leave, { once: true });
    const detach = () => signal?.removeEventListener("abort", leave);
    shared.promise.then(
      (run) => (detach(), resolve(run)),
      (err: unknown) => (detach(), reject(err)),
    );
  });
}

const cacheKey = (input: MonteCarloInput) =>
  hashEngineInput("monteCarlo", input);

/** The finished run for `input`, or null: it never starts one. */
export const peekSimulation = (
  db: Db,
  input: MonteCarloInput,
): Promise<FinishedRun | null> =>
  readProjectionCache<MonteCarloResult>(db, cacheKey(input));

/** Live progress of the run a caller asked for under `runId`: a shared run's, whoever started it,
 *  else that id's own run. Null when done, unknown or not started. */
export function simulationProgress(runId: string) {
  for (const [key, shared] of running)
    if (shared.runIds.has(runId)) return getMonteCarloProgress(key);
  return getMonteCarloProgress(runId);
}

/** The run for `input`, at the page's priority: the finished one, the one in flight, or a new one.
 *  `simulationProgress` follows it under `runId`. */
export async function sharedSimulation(
  ctx: { db: Db; signal?: AbortSignal },
  input: MonteCarloInput,
  runId?: string,
): Promise<FinishedRun> {
  const finished = await peekSimulation(ctx.db, input);
  if (finished) return finished;
  const key = cacheKey(input);
  const start = async (signal: AbortSignal) => ({
    result: await runMonteCarloOffThread(input, {
      priority: "page",
      runId: key,
      signal,
    }),
    computedAt: writeStamp(),
  });
  const shared = running.get(key) ?? startShared(key, start);
  if (runId !== undefined) shared.runIds.add(runId);
  const run = await wait(key, shared, ctx.signal);
  // Each caller writes through its own db: a demo request's db ends with that request.
  await writeProjectionCache(ctx.db, key, run.result, input.seed);
  return run;
}
