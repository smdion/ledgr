import { capMessage } from "@/lib/pure/contributions/contribution-caps";
import { limitHolder } from "@/lib/pure/contributions/joint-caps";
import { TRPCError } from "@trpc/server";
import { listCountingContributionAccounts } from "@/server/data/contribution-accounts";
import { getAllPeople, listJobs } from "@/server/data/people";
import { listAppSettings } from "@/server/data/settings";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";
import { childBirthYearsSetting } from "@/lib/pure/tax/child-birth-years.schema";
import { returnFilerSetting } from "@/lib/pure/tax/filing-status";
import { accountDisplayName } from "@/lib/utils/account-name";
import { resolveOwnerName } from "@/lib/utils/resolve-owner";
import { getLimitGroup } from "@/lib/config/account-types";
import { applyContribActiveFields, fetchContributionProfile } from "./profile";
import type {
  JobRef,
  JobSalaryRef,
} from "@/lib/pure/contributions/contribution-rows";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import * as schema from "@/lib/db/schema";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import { readsOf, type Reads } from "@/server/data/request-scope";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { householdWithdrawalsStart } from "@/server/services/profiles/retirement-year";
import { mergeSalaryProfileJobFields } from "@/lib/pure/household/compensation";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import type { Db } from "@/lib/db";
import { capForSaveCheck } from "@/lib/pure/contributions/cap-request";
import {
  capEffectiveContribs,
  type CapPassHousehold,
  type CapPassRow,
  type CappedRowFields,
} from "@/lib/pure/contributions/cap-pass";
import { activeProfileId } from "@/server/data/active-profile";
import { loadYearIrsLimits } from "./year-irs-limits";

/** The household's cap context: birth years, spouses, limits, filing status, jobs' other-pay rows; the one source for caps. */
export async function loadCapHousehold(
  db: Db,
  people: readonly {
    id: number;
    dateOfBirth: string;
    isPrimaryUser: boolean;
    spousePersonId: number | null;
  }[],
  limits: Record<string, number> | null, // null: the tax year's
  asOf: Date,
  taxYear = asOf.getFullYear(),
  reads: Reads = readsOf(db),
) {
  const appSettings = await reads.load(listAppSettings);
  const settings = await loadActiveRetirementSettings(
    reads,
    appSettings,
    getPrimaryPerson([...people])?.id ?? null,
  );
  // This year's return; unknown: married rules off, never assumed.
  const thisYear = thisYearFilingStatus(appSettings, settings?.filingStatus);
  return {
    people: people.map((p) => ({
      id: p.id,
      spouseId: p.spousePersonId,
      birthYear: Number(p.dateOfBirth.slice(0, 4)),
    })),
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

/** A resolved profile's rows (resolveProfile's output) capped on its own jobs and pay. */
export function capResolvedProfile<
  R extends CapPassRow,
  J extends JobRef,
  S extends JobSalaryRef & { totalComp?: number },
>(
  resolved: { activeContribs: R[]; activeJobs: J[]; jobSalaries: S[] },
  household: CapPassHousehold,
): (R & CappedRowFields)[] {
  return capEffectiveContribs(resolved.activeContribs, {
    ...household,
    activeJobs: resolved.activeJobs,
    jobSalaries: resolved.jobSalaries,
  });
}

type AccountFields = Record<string, Record<string, unknown>>;

export type ContribRowPatch = Partial<
  typeof schema.contributionAccounts.$inferSelect
>;

/** What a contribution save changes, before and after. */
type ContribSaveCheck = {
  /** The Contribution Profile the fields belong to; null: an account edit, under the active one. */
  profileId: number | null;
  /** The profile's account fields before and after (absent: unchanged). */
  before?: AccountFields;
  after?: AccountFields;
  /** Account rows as they'd be after the save (account edits). */
  rowsAfter?: ReadonlyMap<number, ContribRowPatch>;
  /** The accounts the save sets something on. */
  touched: readonly number[];
};

/**
 * Per touched row, what a save leaves over its IRS limit: before and after run the same
 * cap pass, and a row counts only when its limit group ends further over than before.
 * Each line carries the row's maximum. Loads once; the judge runs per year.
 */
async function irsLimitJudge(
  db: Db,
  check: ContribSaveCheck,
  judgedProfileId: number | null,
  asOf: Date,
): Promise<(agesAsOf: number) => string[]> {
  const [allContribs, allJobs, people, salaryMap] = await Promise.all([
    listCountingContributionAccounts(readsOf(db), asOf),
    listJobs(db),
    getAllPeople(db),
    loadEffectiveSalaryProfile(db, null),
  ]);
  let profileFields: AccountFields = {};
  if (check.before === undefined || check.after === undefined) {
    const judged =
      judgedProfileId !== null &&
      (await fetchContributionProfile(db, judgedProfileId));
    profileFields = judged
      ? readContributionActiveFields(judged.contributionActiveFields, judged.id)
          .contributionAccounts
      : {};
  }
  const household = await loadCapHousehold(db, people, null, asOf);
  if (Object.keys(household.limits).length === 0)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `The ${asOf.getFullYear()} IRS contribution limits aren't in the tax data yet, so this contribution can't be checked against them.`,
    });
  const jobs = mergeSalaryProfileJobFields(allJobs, salaryMap);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  return (agesAsOf) => {
    const passFor = (
      fields: AccountFields,
      rowsAfter?: ReadonlyMap<number, ContribRowPatch>,
    ) =>
      capForSaveCheck(
        applyContribActiveFields(
          allContribs
            .map((c) => ({ ...c, ...rowsAfter?.get(c.id) }))
            .filter((c) => c.isActive),
          fields,
        ),
        { ...household, taxYear: agesAsOf },
        jobs,
        salaryMap,
        new Map(),
      );
    const before = passFor(check.before ?? profileFields);
    const after = passFor(check.after ?? profileFields, check.rowsAfter);
    const keyOf = (c: (typeof after)[number]) =>
      `${limitHolder(c)}:${getLimitGroup(c.accountType)}`;
    const overBy = (rows: typeof after) => {
      const m = new Map<string, number>();
      for (const c of rows)
        if (c.cap) m.set(keyOf(c), (m.get(keyOf(c)) ?? 0) + c.cap.overBy);
      return m;
    };
    const was = overBy(before);
    const now = overBy(after);
    return after.flatMap((c) => {
      if (!check.touched.includes(c.id) || !c.cap) return [];
      if ((now.get(keyOf(c)) ?? 0) <= (was.get(keyOf(c)) ?? 0) + 0.01)
        return [];
      const owner = resolveOwnerName(c.personId, nameOf) ?? undefined;
      const name = accountDisplayName(
        { ...c, ownershipType: c.ownership },
        owner,
      );
      return [`${name}: ${capMessage(c)}`];
    });
  };
}

/**
 * Refuse a save that leaves a contribution (further) over its IRS limit, for the active
 * Contribution Profile only; a switch profile gets switchProfileLimitWarning instead.
 */
export async function assertWithinIrsLimits(
  db: Db,
  check: ContribSaveCheck,
  asOf: Date,
): Promise<void> {
  if (check.touched.length === 0) return;
  const activeId = await activeProfileId(db, "contribution");
  if (check.profileId !== null && check.profileId !== activeId) return;
  const judge = await irsLimitJudge(db, check, activeId, asOf);
  const problems = judge(asOf.getFullYear());
  if (problems.length > 0)
    throw new TRPCError({ code: "BAD_REQUEST", message: problems.join(" ") });
}

/**
 * Warning (the save still goes through) for a non-active profile used as a "Changes by
 * year" switch: what it leaves over IRS limits in each year it's in effect, at that year's
 * ages. Null when active, unused as a switch, or within limits every year.
 */
export async function switchProfileLimitWarning(
  db: Db,
  check: ContribSaveCheck & { profileId: number },
  asOf: Date,
): Promise<string | null> {
  if (check.touched.length === 0) return null;
  if (check.profileId === (await activeProfileId(db, "contribution")))
    return null;
  const thisYear = asOf.getFullYear();
  const [switchRows, profiles, retirementYear] = await Promise.all([
    db
      .select({
        year: schema.retirementSalaryOverrides.projectionYear,
        profileId: schema.retirementSalaryOverrides.contributionProfileId,
      })
      .from(schema.retirementSalaryOverrides),
    db
      .select({ id: schema.contributionProfiles.id })
      .from(schema.contributionProfiles),
    householdWithdrawalsStart(db, asOf),
  ]);
  const lastWorkingYear =
    retirementYear !== null ? retirementYear - 1 : thisYear;
  // Rows naming a profile that still exists (as the projection reads them).
  const profileIds = new Set(profiles.map((p) => p.id));
  const contribSwitches = switchRows.filter(
    (r) => r.profileId != null && profileIds.has(r.profileId),
  );
  const years = new Set<number>();
  for (const row of contribSwitches) {
    if (row.profileId !== check.profileId) continue;
    const next = Math.min(
      ...contribSwitches.filter((o) => o.year > row.year).map((o) => o.year),
    );
    for (
      let y = Math.max(row.year, thisYear);
      y <= Math.min(next - 1, lastWorkingYear);
      y++
    )
      years.add(y);
  }
  if (years.size === 0) return null;
  const judge = await irsLimitJudge(db, check, check.profileId, asOf);
  const over = [...years]
    .sort((a, b) => a - b)
    .map((y) => ({ year: y, problems: judge(y) }))
    .filter((o) => o.problems.length > 0);
  if (over.length === 0) return null;
  const first = over[0]!;
  // The years over, as runs: "2038–2049, 2054".
  const runs: [number, number][] = [];
  for (const { year } of over) {
    const run = runs[runs.length - 1];
    if (run && run[1] === year - 1) run[1] = year;
    else runs.push([year, year]);
  }
  const when = runs
    .map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`))
    .join(", ");
  return `Over the IRS limits in ${when} at those years' ages (judged on today's limits and pay) — the projection cuts it to the limit then. ${first.year}: ${first.problems.join(" ")}`;
}

/** The save check for helpers this module imports (they can't import it). */
export type ContribSaveChecker = (
  db: Db,
  check: ContribSaveCheck,
) => Promise<void>;

/** The account ids a contribution-fields change sets a value on (value,
 *  method or active flag differ from before). */
export function touchedContribAccounts(
  before: Record<string, Record<string, unknown>> | undefined,
  after: Record<string, Record<string, unknown>>,
): number[] {
  const keys = ["contributionValue", "contributionMethod", "isActive"];
  return Object.keys(after)
    .filter((id) =>
      keys.some((k) => String(before?.[id]?.[k]) !== String(after[id]?.[k])),
    )
    .map(Number);
}
