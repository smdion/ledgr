/** The fixed-return Projection for one engine input, read from the projection cache. */
import type { Db } from "@/lib/db";
import {
  wordedRun,
  type WordedRun,
} from "@/lib/config/display-labels/projection-notes";
import { calculateProjection } from "@/lib/pure/engine";
import type { RequestScope } from "@/server/data/request-scope";
import {
  hashEngineInput,
  readProjectionCache,
  writeProjectionCache,
} from "./projection-cache";

type ProjectionResult = WordedRun<ReturnType<typeof calculateProjection>>;

/** The cached run for this input (its notes worded), or a new run written to the cache; a
 *  request's calls with one input share it, so the engine runs once. `forceRefresh` skips the read and the share: the
 *  explicit "Run Simulation" action, not the default query path. */
export async function projectionResultFor(
  { db, scope }: { db: Db; scope: RequestScope },
  engineInput: Parameters<typeof calculateProjection>[0],
  forceRefresh?: boolean,
): Promise<ProjectionResult> {
  const inputHash = hashEngineInput("deterministic", engineInput);
  const run = async () => {
    const cached = forceRefresh
      ? null
      : await readProjectionCache<ProjectionResult>(db, inputHash);
    if (cached) return cached.result;
    const result = wordedRun(calculateProjection(engineInput));
    await writeProjectionCache(db, inputHash, result, null);
    return result;
  };
  if (forceRefresh || db !== scope.db) return run();
  return scope.share(`projection-result:${inputHash}`, run);
}
