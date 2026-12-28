/** The engine payload's yearly rises held in the app settings. */
import {
  SK_BROKERAGE_CONTRIBUTION_INCREASE,
  SK_IRS_LIMIT_GROWTH_RATE,
} from "@/lib/constants/settings-keys";
import { log } from "@/lib/logger";
import { readIrsLimitGrowthRate } from "@/lib/pure/tax/stored-tax-year";
import { toNumber } from "@/lib/utils/numbers";
import type { RetirementData } from "./load";

/** How fast brokerage saving and the IRS limits rise each year; unset, the limits follow the
 *  plan's inflation (`plan.annualInflation`). */
export function growthSettings(
  settingsMap: ReadonlyMap<
    string,
    RetirementData["allAppSettings"][number]["value"]
  >,
  plan: { annualInflation: string },
) {
  const rampRaw = settingsMap.get(SK_BROKERAGE_CONTRIBUTION_INCREASE);
  const brokerageContributionRamp =
    rampRaw != null && rampRaw !== "null" && rampRaw !== '"0"'
      ? toNumber(String(rampRaw).replace(/"/g, ""))
      : 0;
  // Settable in Settings → Reference Data → IRS Limits.
  const { rate: irsLimitGrowthRate, clampedFrom } = readIrsLimitGrowthRate(
    settingsMap.get(SK_IRS_LIMIT_GROWTH_RATE),
    toNumber(plan.annualInflation),
  );
  // A rate outside [0, MAX] is used clamped: logged, so it is findable.
  if (clampedFrom !== undefined)
    log("warn", "irs_limit_growth_rate_clamped", {
      from: clampedFrom,
      used: irsLimitGrowthRate,
    });

  return { brokerageContributionRamp, irsLimitGrowthRate };
}
