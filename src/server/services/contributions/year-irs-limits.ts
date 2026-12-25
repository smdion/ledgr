/** The IRS limits a calendar year reads, for the pages' caps: the projection's limits rule. */
import type { Reads } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";
import { SK_IRS_LIMIT_GROWTH_RATE } from "@/lib/constants/settings-keys";
import { HELD_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";
import { resolveTaxParams } from "@/lib/pure/tax/resolve-tax-params";
import { listContributionLimits } from "@/server/data/tax-tables";
import { getAllPeople } from "@/server/data/people";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { toNumber } from "@/lib/utils/numbers";
import {
  readIrsLimitGrowthRate,
  yearIrsLimits,
} from "@/lib/pure/tax/stored-tax-year";

/** A caller's loadActiveRetirementSettings result, so the plan isn't read twice. */
type ActivePlan = Awaited<ReturnType<typeof loadActiveRetirementSettings>>;

/**
 * The IRS limits `year` reads by the projection's picker and growth (`yearIrsLimits`): the newest
 * stored year's at or before it (else the oldest), grown at the limit growth rate (unset: the
 * active plan's inflation). No stored limits at all throws, as the paycheck and projection do.
 */
export async function loadYearIrsLimits(
  reads: Reads,
  year: number,
  activePlan?: ActivePlan,
): Promise<Record<string, number>> {
  const [rows, settings] = await Promise.all([
    reads.load(listContributionLimits),
    reads.load(listAppSettings),
  ]);
  const growthRate = settings.find((s) => s.key === SK_IRS_LIMIT_GROWTH_RATE);
  const plan =
    activePlan === undefined
      ? await loadActiveRetirementSettings(
          reads,
          settings,
          getPrimaryPerson(await reads.load(getAllPeople))?.id ?? null,
        )
      : activePlan;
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
    readIrsLimitGrowthRate(
      growthRate?.value,
      plan ? toNumber(plan.annualInflation) : null,
    ).rate,
  ).limits;
}
