/** Where a run's asset class figures come from, as the screen says it: market history or
 *  Vanguard's forecast, and the classes that hold the household's own numbers instead. */
import { CLASS_FORECAST_SOURCE } from "@/lib/config/class-forecasts";
import { CLASS_HISTORY_MIX_SOURCE } from "@/lib/config/class-history";
import type { ReturnSource } from "@/lib/constants/return-source";
import {
  CLASS_CORRELATIONS,
  CORRELATION_ESTIMATE_SOURCE,
  CORRELATION_HISTORY_SOURCE,
  CORRELATION_YEARS,
} from "@/lib/config/class-correlations";
import type { MixSource } from "@/lib/config/published-mix";
import type { SourcedCorrelation } from "@/server/data/asset-class-correlations";
import type {
  AssetClassOverride,
  StoredAssetClass,
} from "./household-assumptions";

const SHIPPED_CLASS_SOURCE: Record<ReturnSource, MixSource> = {
  history: CLASS_HISTORY_MIX_SOURCE,
  forecast: CLASS_FORECAST_SOURCE,
};

/** A class is the household's own when its row names no source, or a change to it was saved or sent
 *  with the run. */
export function classFigures(
  model: {
    classesFrom: ReturnSource;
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
      published:
        own.length < classes.length
          ? SHIPPED_CLASS_SOURCE[model.classesFrom]
          : null,
      own: own.map((c) => c.name),
    },
  };
}

/** Where the correlations between these classes come from. A pair marked as the published history
 *  counts as it only at the shipped value, because an edit in the database leaves the mark. */
export function correlationSources(
  pairs: readonly SourcedCorrelation[],
  classes: readonly { id: number; name: string }[],
): {
  /** The years of market history the shipped pairs come from; null when no pair holds one. */
  history: string | null;
  estimate: boolean;
  /** The pairs with the household's own value, each as its two class names. */
  own: [string, string][];
} {
  const nameOf = new Map(classes.map((c) => [c.id, c.name]));
  const found: ReturnType<typeof correlationSources> = {
    history: null,
    estimate: false,
    own: [],
  };
  for (const { classAId, classBId, correlation, source } of pairs) {
    const a = nameOf.get(classAId);
    const b = nameOf.get(classBId);
    if (a === undefined || b === undefined || a === b) continue;
    const shipped = CLASS_CORRELATIONS.some(
      ([x, y, value]) =>
        value === correlation && ((x === a && y === b) || (x === b && y === a)),
    );
    if (source === CORRELATION_HISTORY_SOURCE && shipped)
      found.history = CORRELATION_YEARS;
    else if (source === CORRELATION_ESTIMATE_SOURCE) found.estimate = true;
    else found.own.push([a, b]);
  }
  return found;
}
