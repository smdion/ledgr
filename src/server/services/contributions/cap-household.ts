/** The household as the IRS-limit cap pass reads it. */
import { getAllPeople } from "@/server/data/people";
import { listAppSettings } from "@/server/data/settings";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";
import { readsOf, type Reads } from "@/server/data/request-scope";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";
import { childBirthYearsSetting } from "@/lib/pure/tax/child-birth-years.schema";
import { returnFilerSetting } from "@/lib/pure/tax/filing-status";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { capPeopleOf } from "@/lib/pure/contributions/cap-contributions";
import type { DbOrTx } from "@/lib/db";
import { loadYearIrsLimits } from "./year-irs-limits";

/** The household's cap context: birth years, spouses, limits, filing status, jobs' other-pay rows; the one source for caps. */
export async function loadCapHousehold(
  db: DbOrTx,
  people: readonly Pick<
    Awaited<ReturnType<typeof getAllPeople>>[number],
    "id" | "dateOfBirth" | "isPrimaryUser" | "medicareStart"
  >[],
  limits: Record<string, number> | null, // null: the tax year's
  asOf: Date,
  taxYear = asOf.getFullYear(),
  reads: Reads = readsOf(db),
) {
  const appSettings = await reads.load(listAppSettings);
  const settings = await loadActiveRetirementSettings(
    reads,
    appSettings,
    getPrimaryPerson(people)?.id ?? null,
  );
  // This year's return; unknown: married rules off, never assumed.
  const thisYear = thisYearFilingStatus(appSettings, settings?.filingStatus);
  return {
    people: capPeopleOf(people),
    limits: limits ?? (await loadYearIrsLimits(reads, taxYear, settings)),
    filingStatus: thisYear.status ?? "",
    filingStatusSource: thisYear.source,
    retirementProfileFilingStatus: settings?.filingStatus ?? null,
    /** Who files a one-person return (returnFilerSetting); null: the primary person. */
    returnFilerId: returnFilerSetting(appSettings),
    /** The children on the return, by birth year; null: not entered. */
    childBirthYears: childBirthYearsSetting(appSettings),
    taxYear,
    asOf,
    earnings: await reads.load(listPaycheckEarnings),
  };
}
