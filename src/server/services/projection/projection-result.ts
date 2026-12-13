/** The fixed-return Projection for one engine input, read from the projection cache. */
import type { Db } from "@/lib/db";
import { calculateProjection } from "@/lib/pure/engine";
import {
  hashEngineInput,
  readProjectionCache,
  writeProjectionCache,
} from "./projection-cache";

type ProjectionResult = ReturnType<typeof calculateProjection>;

/** The cached run for this input, or a new run written to the cache. `forceRefresh` skips the
 *  read: the explicit "Run Simulation" action, not the default query path. */
export async function projectionResultFor(
  db: Db,
  engineInput: Parameters<typeof calculateProjection>[0],
  forceRefresh?: boolean,
): Promise<ProjectionResult> {
  const inputHash = hashEngineInput("deterministic", engineInput);
  const cached = forceRefresh
    ? null
    : await readProjectionCache<ProjectionResult>(db, inputHash);
  if (cached) return cached.result;
  const result = calculateProjection(engineInput);
  await writeProjectionCache(db, inputHash, result, null);
  return result;
}
