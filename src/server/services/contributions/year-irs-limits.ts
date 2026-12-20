/** The IRS limits a calendar year reads, for the pages' caps: the projection's limits rule. */
import type { Reads } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";
import { SK_IRS_LIMIT_GROWTH_RATE } from "@/lib/constants/settings-keys";
import { HELD_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";
import { resolveTaxParams } from "@/lib/pure/tax/resolve-tax-params";
import { listContributionLimits } from "@/server/data/tax-tables";
import {
  readIrsLimitGrowthRate,
  yearIrsLimits,
} from "@/lib/pure/tax/stored-tax-year";

/**
 * The IRS limits `year` reads: the newest stored year's at or before it (else the oldest), grown
 * from that year at the IRS limit growth rate, by the projection's picker and growth
 * (`yearIrsLimits`). No stored limits at all throws, as the paycheck and the projection do.
 */
export async function loadYearIrsLimits(
  reads: Reads,
  year: number,
): Promise<Record<string, number>> {
  const [rows, settings] = await Promise.all([
    reads.load(listContributionLimits),
    reads.load(listAppSettings),
  ]);
  const growthRate = settings.find((s) => s.key === SK_IRS_LIMIT_GROWTH_RATE);
  const stored = resolveTaxParams(
    {
      vintage: [],
      contributionLimits: rows,
      withholdingBrackets: [],
      ltcgBrackets: [],
      irmaaBrackets: [],
      fpl: [],
    },
    year,
  );
  return yearIrsLimits(
    {
      limits: stored.limits,
      limitsYear: stored.resolvedYear,
      held: HELD_LIMIT_KEYS,
    },
    year,
    readIrsLimitGrowthRate(growthRate?.value).rate,
  ).limits;
}
