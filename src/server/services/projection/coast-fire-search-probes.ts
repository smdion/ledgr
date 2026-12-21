/** The Simulation runs of Coast FIRE's age search (computeCoastFireSimulation in coast-fire.ts)
 *  and of its age check (computeCoastFireProbe in coast-fire-probe.ts). */
import type { Db } from "@/lib/db";
import type {
  MonteCarloInput,
  MonteCarloResult,
} from "@/lib/pure/simulation/monte-carlo.types";
import {
  runMonteCarloOffThread,
  type RunOptions,
} from "@/server/services/simulation/monte-carlo-worker-client";
import {
  buildCoastFireProfileSwitches,
  simulatedCoastFireMaxFailures,
  simulatedCoastFirePasses,
} from "@/lib/pure/retirement/coast-fire";
import {
  hashEngineInput,
  readProjectionCache,
  writeProjectionCache,
} from "@/server/services/projection/projection-cache";
import { writeStamp } from "@/lib/utils/clock";

type WholeRun = { result: MonteCarloResult; computedAt: Date };

/** One search's probes: each stops contributions and match from its age on, on `base`'s one seed.
 *  Each age runs once, a whole run kept in the projection cache so the search and an age check
 *  share it (`fresh` runs it again). Each run shows its age and step of the caller's `steps`. */
export function coastFireProbes(
  base: MonteCarloInput,
  options: RunOptions,
  threshold: number,
  context: { db: Db; fresh?: boolean; steps?: number },
) {
  let count = 0;
  const steps = context.steps ?? 1;
  /** The next run's options: its age and step, counting only the runs that run. */
  const nextRun = (coastAge: number): RunOptions => {
    count += 1;
    return { ...options, step: { age: coastAge, step: count, steps } };
  };
  const runs = new Map<number, Promise<WholeRun>>();
  const probeInput = (coastAge: number) => ({
    ...base,
    engineInput: {
      ...base.engineInput,
      profileSwitches: buildCoastFireProfileSwitches(
        base.engineInput,
        coastAge,
      ),
    },
  });
  /** Keeps a run that went through every trial, so a later call at its age reads it. */
  const keep = async (coastAge: number, result: MonteCarloResult) => {
    const input = probeInput(coastAge);
    const hash = hashEngineInput("coastFireProbe", input);
    await writeProjectionCache(context.db, hash, result, input.seed);
    const run = { result, computedAt: writeStamp() };
    runs.set(coastAge, Promise.resolve(run));
    return run;
  };
  const wholeRun = async (coastAge: number): Promise<WholeRun> => {
    const hash = hashEngineInput("coastFireProbe", probeInput(coastAge));
    const cached = context.fresh
      ? null
      : await readProjectionCache<MonteCarloResult>(context.db, hash);
    if (cached) return cached;
    const options = nextRun(coastAge);
    return keep(
      coastAge,
      await runMonteCarloOffThread(probeInput(coastAge), options),
    );
  };
  /** The whole run at `coastAge` and when it ran: its figures are shown. */
  const probeRun = (coastAge: number) => {
    const known = runs.get(coastAge);
    if (known) return known;
    const run = wholeRun(coastAge);
    runs.set(coastAge, run);
    return run;
  };
  const probeSimulation = async (coastAge: number) =>
    (await probeRun(coastAge)).result;
  const passes = (run: MonteCarloResult) =>
    simulatedCoastFirePasses(run, threshold);
  // A search probe only passes or fails, so it stops once more trials fail than a pass allows.
  // One that didn't stop ran whole: it is kept, and the found age's figures reuse it.
  const maxFailures = simulatedCoastFireMaxFailures(base.numTrials, threshold);
  const probeAt = async (coastAge: number) => {
    const known = runs.get(coastAge);
    if (known) return passes((await known).result);
    const run = await runMonteCarloOffThread(probeInput(coastAge), {
      ...nextRun(coastAge),
      maxFailures,
    });
    if (run) await keep(coastAge, run);
    return run !== null && passes(run);
  };
  return {
    probeRun,
    probeSimulation,
    passes,
    probeAt,
    count: () => count,
  };
}
