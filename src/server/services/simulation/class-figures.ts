/** Where a run's asset class figures come from, as the screen says it: the published forecast, and
 *  the classes that hold the household's own numbers instead. */
import { CLASS_FORECAST_SOURCE } from "@/lib/config/class-forecasts";
import type { MixSource } from "@/lib/config/published-mix";
import type {
  AssetClassOverride,
  StoredAssetClass,
} from "./household-assumptions";

/** A class is the household's own when its row names no source, or a change to it was saved or sent
 *  with the run. */
export function classFigures(
  model: {
    dbAssetClasses: readonly StoredAssetClass[];
    savedAssetOverrides: readonly AssetClassOverride[];
  },
  run: readonly AssetClassOverride[] = [],
): {
  hasAssetClassOverrides: boolean;
  classFigures: {
    /** Null when every class is the household's own. */
    published: MixSource | null;
    /** The names of the household's own classes. */
    own: string[];
  };
} {
  const changed = new Set(
    [...model.savedAssetOverrides, ...run].map((o) => o.id),
  );
  const classes = model.dbAssetClasses;
  const own = classes.filter((c) => c.ownFigures || changed.has(c.id));
  return {
    hasAssetClassOverrides: changed.size > 0,
    classFigures: {
      published: own.length < classes.length ? CLASS_FORECAST_SOURCE : null,
      own: own.map((c) => c.name),
    },
  };
}
