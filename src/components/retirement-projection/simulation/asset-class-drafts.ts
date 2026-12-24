/** The asset class editor's text and what its Apply saves. */
import { rateNumberToStore } from "@/lib/utils/match-rate";
import type {
  AssetClassOverride,
  SimulationInputs,
} from "./mc-simulation-types";

type ShownClass = SimulationInputs["assetClasses"][number];
type Drafts = Record<number, string>;

/** A fraction as the editor's text: a percent to one decimal. */
export const percentDraft = (rate: number) => (rate * 100).toFixed(1);

/** A typed percent as a fraction, and whether it differs from the figure shown ("6" is "6.0");
 *  undefined when nothing was typed, or no number. */
function typedRate(draft: string | undefined, shown: number) {
  const percent = parseFloat(draft ?? "");
  if (Number.isNaN(percent)) return undefined;
  const changed = percent !== parseFloat(percentDraft(shown));
  return { rate: rateNumberToStore(percent), changed };
}

/** What Apply sends: only the classes and figures typed, which the save adds to what is stored.
 *  A typed return is the compounded one. */
export function typedChanges(
  classes: readonly ShownClass[],
  returns: Drafts,
  vols: Drafts,
): AssetClassOverride[] {
  return classes.flatMap((ac) => {
    const typedReturn = typedRate(returns[ac.id], ac.compoundedReturn);
    const typedVol = typedRate(vols[ac.id], ac.stdDev);
    const change: AssetClassOverride = { id: ac.id };
    // A new volatility can move a return stored as an average, so a return typed with it is saved
    // even when it is the one shown.
    if (typedReturn && (typedReturn.changed || typedVol?.changed))
      change.compoundedReturn = typedReturn.rate;
    if (typedVol?.changed) change.stdDev = typedVol.rate;
    return Object.keys(change).length > 1 ? [change] : [];
  });
}
