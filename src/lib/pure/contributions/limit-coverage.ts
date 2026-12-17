/** The HSA coverage an IRS limit reads: a person's own, and whether married spouses share one
 *  family limit (Pub 969). */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
  getLimitGroup,
  type AccountCategory,
} from "@/lib/config/account-types";
import { HSA_FAMILY_COVERAGE } from "@/lib/config/enum-values";
import { returnSpouses, type SpouseLink } from "@/lib/config/filing-status";
import { MARRIED_FILING_STATUSES } from "@/lib/config/tax-params";
import { ageInYearOf } from "@/lib/pure/household/age";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";
import type { CapContext, CapRow } from "./contribution-caps.types";
import { irsLimitBaseKey, resolvePriorYearLimit } from "./irs-limits";

/** Family if any of the coverages is, else the first one given. */
export function combinedCoverage(
  coverages: readonly (string | null)[],
): string | null {
  if (coverages.includes(HSA_FAMILY_COVERAGE)) return HSA_FAMILY_COVERAGE;
  return coverages.find((c) => c !== null) ?? null;
}

const includes = (list: readonly string[], s: string) => list.includes(s);

/**
 * Whether a household limit with a coverage variant (HSA) is one shared limit: married with
 * either spouse on family coverage (Pub 969). Read by both the caps and Milestones.
 */
export function sharesHouseholdLimit(
  accountType: string,
  filingStatus: string,
  coverages: readonly (string | null)[],
): boolean {
  const cfg = getAccountTypeConfig(accountType as AccountCategory);
  return (
    cfg.isHouseholdLimit &&
    !!cfg.irsLimitKeys?.coverageVariant &&
    includes(MARRIED_FILING_STATUSES, filingStatus) &&
    coverages.includes(HSA_FAMILY_COVERAGE)
  );
}

/** A row as its limit's coverage reads it: whose it is (null = joint) and its stored coverage. */
export type CoverageRow = Pick<
  CapRow,
  "personId" | "accountType" | "hsaCoverageType"
>;

/**
 * The coverage `accountType`'s limit group reads from `rows` (others are skipped): each person's
 * own, the joint rows', and whether `spouses` (returnSpouses) share one family limit. `limitFor` is
 * the coverage a limit is sized at; joint rows (null) are held to a household sum, Family if shared.
 */
export function limitCoverage(
  accountType: AccountCategory,
  filingStatus: string,
  rows: readonly CoverageRow[],
  spouses: readonly number[],
) {
  const group = getLimitGroup(accountType);
  const matters =
    !!getAccountTypeConfig(accountType).irsLimitKeys?.coverageVariant;
  const own = new Map<number, (string | null)[]>();
  const jointRows: (string | null)[] = [];
  for (const r of rows) {
    if (group === null || getLimitGroup(r.accountType) !== group) continue;
    const coverage = r.hsaCoverageType;
    if (r.personId === null) jointRows.push(coverage);
    else own.set(r.personId, [...(own.get(r.personId) ?? []), coverage]);
  }
  const byPerson = new Map(
    [...own].map(([pid, c]) => [pid, matters ? combinedCoverage(c) : null]),
  );
  const joint = matters ? combinedCoverage(jointRows) : null;
  const pooled = (personId: number | null) =>
    personId === null || spouses.includes(personId);
  const sharedFamily =
    spouses.length === 2 &&
    sharesHouseholdLimit(accountType, filingStatus, [
      ...spouses.map((id) => byPerson.get(id) ?? null),
      joint,
    ]);
  const limitFor = (personId: number | null) =>
    sharedFamily && pooled(personId)
      ? HSA_FAMILY_COVERAGE
      : personId === null
        ? null
        : (byPerson.get(personId) ?? null);
  return { matters, byPerson, joint, sharedFamily, pooled, limitFor };
}
export type LimitCoverage = ReturnType<typeof limitCoverage>;

/** The cap pass's rows (everyone's), filing status and people, and whose limit is asked for (null:
 *  a joint row's). */
export type CoverageHousehold = {
  rows: readonly CoverageRow[];
  filingStatus: CapContext["filingStatus"];
  people: readonly SpouseLink[];
  personId: number | null;
};

/** The coverage a person's limit for `accountType` is sized at; null for a key with no IRS limit
 *  (a sub-type's display key). */
export function personLimitCoverage(
  accountType: string,
  household: CoverageHousehold,
): string | null {
  const type = categoriesWithIrsLimit().find((c) => c === accountType);
  if (!type) return null;
  const { rows, filingStatus, people, personId } = household;
  const spouses = returnSpouses(filingStatus, people);
  return limitCoverage(type, filingStatus, rows, spouses).limitFor(personId);
}

/** The household as the prior year's room reads it: the cap's rows with their stored prior-year
 *  money, that tax year, its limits, and the people (each one's catch-up). */
export type PriorYearHousehold = Omit<CoverageHousehold, "rows"> & {
  rows: readonly (CoverageRow & {
    priorYearContribAmount: string;
    priorYearContribYear: number | null;
  })[];
  priorYear: {
    year: number;
    limits: Record<string, number>;
    people: readonly { id: number; dateOfBirth: string }[];
  };
};

/** Others' prior-year money held against a person's prior-year limit: each other spouse's past
 *  their own catch-up under a family limit both share (the cap's othersShare, for that year).
 *  0 for anyone outside the return's spouses. Null when a spouse's limit lacks a row it needs. */
export function othersPriorYear(
  accountType: string,
  household: PriorYearHousehold,
): number | null {
  const type = categoriesWithIrsLimit().find((c) => c === accountType);
  const { rows, filingStatus, people, personId, priorYear } = household;
  const spouses = returnSpouses(filingStatus, people);
  const coverage = type && limitCoverage(type, filingStatus, rows, spouses);
  if (!coverage || !coverage.sharedFamily || !coverage.pooled(personId))
    return 0;
  const keys = getAccountTypeConfig(type).irsLimitKeys;
  const base = keys
    ? priorYear.limits[irsLimitBaseKey(keys, HSA_FAMILY_COVERAGE)]
    : undefined;
  const group = getLimitGroup(type);
  let others = 0;
  for (const p of priorYear.people) {
    if (p.id === personId || !spouses.includes(p.id)) continue;
    const money = sumBy(
      rows.filter(
        (r) =>
          r.personId === p.id &&
          getLimitGroup(r.accountType) === group &&
          r.priorYearContribYear === priorYear.year,
      ),
      (r) => toNumber(r.priorYearContribAmount),
    );
    if (money === 0) continue;
    const limit = resolvePriorYearLimit(
      type,
      ageInYearOf(p.dateOfBirth, priorYear.year + 1),
      HSA_FAMILY_COVERAGE,
      priorYear.limits,
    );
    if (limit === null || base === undefined) return null;
    others += Math.max(0, money - (limit - base));
  }
  return roundToCents(others);
}
