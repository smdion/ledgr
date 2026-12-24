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
import type { CapContext, CapPerson, CapRow } from "./contribution-caps.types";
import type { AccountMoney } from "./account-money-shares";
import { monthShare, WHOLE_YEAR } from "./already-in";
import { irsLimitBaseKey, irsLimitOrNull } from "./irs-limits";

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
type PriorYearHousehold = Omit<CoverageHousehold, "rows"> & {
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

/** Others' prior-year money held against a person's prior-year limit (othersPastCatchUp). */
export function othersPriorYear(
  accountType: string,
  household: PriorYearHousehold,
): number | null {
  const { year, limits, people } = household.priorYear;
  const inYear = new Map(
    people.map((p) => [p.id, { age: ageInYearOf(p.dateOfBirth, year) }]),
  );
  return othersPastCatchUp(accountType, household, limits, inYear, (r) =>
    r.priorYearContribYear === year ? toNumber(r.priorYearContribAmount) : 0,
  );
}

/** The household as the room so far reads it: the cap pass's, and each row's share of its
 *  account's money so far (splitYtdActuals; empty: the household has none). */
type SoFarHousehold = Pick<CapContext, "taxYear" | "limits"> &
  Omit<CoverageHousehold, "rows" | "people"> & {
    people: readonly Omit<CapPerson, "wages">[];
    rows: readonly (CoverageRow & { id: number })[];
    soFar: ReadonlyMap<number, AccountMoney>;
  };

/** The household as a person's cards read their limits' room. */
export type RoomHousehold = Omit<PriorYearHousehold, "people"> & SoFarHousehold;

/** Others' money so far held against a person's limit (othersPastCatchUp), employer money too
 *  when it counts. Null as well when the household has none: every view is then the planned year. */
export function othersSoFar(
  accountType: string,
  household: SoFarHousehold,
): number | null {
  const { taxYear, limits, people, soFar } = household;
  if (soFar.size === 0) return null;
  const inYear = new Map(
    people.flatMap(({ id, birthYear, coveredMonths }) =>
      birthYear === null
        ? []
        : [[id, { age: taxYear - birthYear, coveredMonths }] as const],
    ),
  );
  return othersPastCatchUp(
    accountType,
    household,
    limits,
    inYear,
    (r, matchCounts) => {
      const money = soFar.get(r.id);
      if (!money) return 0;
      return money.contributions + (matchCounts ? money.employerMatch : 0);
    },
  );
}

/** Others' money in one tax year held against a person's limit: the other spouse's past their own
 *  catch-up, under a family limit both share. 0 for anyone outside the return's spouses. Null
 *  when a limit row it needs is missing, or the spouse's age that year (`inYear`) is unknown. */
function othersPastCatchUp<R extends CoverageRow>(
  accountType: string,
  household: Omit<CoverageHousehold, "rows"> & { rows: readonly R[] },
  limits: Record<string, number>,
  inYear: ReadonlyMap<
    number,
    { age: number } & Pick<CapPerson, "coveredMonths">
  >,
  moneyOf: (row: R, matchCounts: boolean) => number,
): number | null {
  const type = categoriesWithIrsLimit().find((c) => c === accountType);
  const { rows, filingStatus, people, personId } = household;
  const spouses = returnSpouses(filingStatus, people);
  const coverage = type && limitCoverage(type, filingStatus, rows, spouses);
  if (!coverage || !coverage.sharedFamily || !coverage.pooled(personId))
    return 0;
  const { irsLimitKeys: keys, matchCountsTowardLimit } =
    getAccountTypeConfig(type);
  const base = keys
    ? limits[irsLimitBaseKey(keys, HSA_FAMILY_COVERAGE)]
    : undefined;
  const group = getLimitGroup(type);
  let others = 0;
  for (const id of spouses) {
    if (id === personId) continue;
    const money = sumBy(
      rows.filter(
        (r) => r.personId === id && getLimitGroup(r.accountType) === group,
      ),
      (r) => moneyOf(r, matchCountsTowardLimit),
    );
    if (money === 0) continue;
    const spouse = inYear.get(id);
    if (!spouse || base === undefined) return null;
    const { age, coveredMonths = WHOLE_YEAR } = spouse;
    const limit = irsLimitOrNull(type, age, HSA_FAMILY_COVERAGE, limits);
    if (limit === null) return null;
    const catchUp = (limit - base) * monthShare(coveredMonths);
    others += Math.max(0, money - catchUp);
  }
  return roundToCents(others);
}
