import type {
  RothIraRoute,
  TaxTreatment,
  ContributionMethod,
} from "@/lib/config/enum-values";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import {
  type AccountCategory,
  getParentCategory,
  getDefaultTaxTreatment,
} from "@/lib/config/account-types";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels/performance";
import {
  type SalaryProfileActiveMap,
  mergeSalaryProfileJobFields,
} from "@/lib/pure/household/compensation";
import type { Db } from "@/lib/db";
import { sumBy } from "@/lib/utils/math";
import { entryWithMatch } from "@/server/services/contributions/entry-match";
import { activeProfileId } from "@/server/data/active-profile";
import { refuseContributionProblems } from "@/server/services/stored-values/profile-problems";

/** Resolve a profile against live data (`liveJobSalaries` already reflects the active
 *  Salary Profile); generic so callers get their own row types back with fields applied. */
export function resolveProfile<
  C extends typeof schema.contributionAccounts.$inferSelect,
  J extends { id: number; personId: number },
  S extends {
    job: { id: number; personId: number };
    /** Payroll contribution basis (base salary). */
    salary: number;
    /** Un-blended current salary, BEFORE any bonus. The base every bonus
     *  formula multiplies; `salary` above may already include a bonus, so
     *  computing off it would compound. */
    baseSalary: number;
    bonusGross: number;
    totalComp: number;
  },
>(
  profile: Pick<
    typeof schema.contributionProfiles.$inferSelect,
    "contributionActiveFields"
  > & { id?: number },
  liveContribs: C[],
  liveJobs: J[],
  liveJobSalaries: S[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
) {
  const activeContribs = applyContribActiveFields(
    liveContribs,
    readContributionActiveFields(profile.contributionActiveFields, profile.id)
      .contributionAccounts,
  );

  // Pay schedule comes from the Salary Profile entry, as salary does.
  const patchedJobs = mergeSalaryProfileJobFields(
    liveJobs,
    salaryProfileActiveMap,
  );

  const activeJobs = patchedJobs.map((j) => ({
    id: j.id,
    personId: j.personId,
    payPeriod: j.payPeriod,
  }));

  const onBase = (js: S) => ({ ...js, salary: js.baseSalary });
  const jobSalaries = liveJobSalaries.map(onBase);
  // Null while a job has no pay recorded: a sum of the rest would read as the household's.
  const combinedSalary = liveJobs.every((j) => salaryProfileActiveMap.has(j.id))
    ? sumBy(jobSalaries, (js) => js.salary)
    : null;

  return {
    activeContribs,
    activeJobs,
    jobSalaries,
    combinedSalary,
    patchedJobs,
  };
}

/** What a profile's active fields put on an account row (with profile-only
 *  fields like displayNameCustom). */
type ContributionActiveFields = {
  contributionValue: string | number;
  contributionMethod: ContributionMethod;
  /** The saved match type, when Ledgr has no such type: a page that computes stops on it. */
  unknownMatchType?: string;
  /** Also taken from bonus checks — always set once active fields apply. */
  fromBonus: boolean | undefined;
  /** A Roth IRA account's route — absent = direct. */
  rothRoute?: RothIraRoute;
  displayNameCustom?: string;
};

/** A contribution account row as readContributionRows reads it. */
type ReadContributionRow = typeof schema.contributionAccounts.$inferSelect & {
  trackedLabel: string | null;
};

export type ContribRowWithActiveFields = ReadContributionRow &
  ContributionActiveFields;

/** Account rows with a profile's active fields merged on; a row whose profile
 *  sets no value is left out, as is an `isActive=false` row. */
export function applyContribActiveFields<
  R extends typeof schema.contributionAccounts.$inferSelect,
>(
  rows: readonly (R | (R & ContributionActiveFields))[],
  allFields: Record<string, Record<string, unknown>>,
  /** `true` for the What-If layer over resolved rows: a row with no entry here keeps its value. */
  isOverlay = false,
): (R & ContributionActiveFields)[] {
  return rows
    .map((row): (R & ContributionActiveFields) | null => {
      const activeFields = allFields[String(row.id)];
      // The first layer needs a value (there is no base value). An overlay entry
      // can change only another field (e.g. fromBonus) of a resolved row.
      if (!activeFields) {
        return isOverlay ? (row as R & ContributionActiveFields) : null;
      }
      if (!isOverlay && activeFields.contributionValue === undefined)
        return null;
      return {
        ...row,
        ...entryWithMatch(row, activeFields, isOverlay ? {} : allFields),
        // An overlay layer that doesn't set it keeps the first layer's.
        fromBonus:
          (activeFields.fromBonus ??
            (row as Partial<ContributionActiveFields>).fromBonus) === true,
      } as R & ContributionActiveFields;
    })
    .filter((row): row is R & ContributionActiveFields => row !== null)
    .filter((row) => row.isActive !== false);
}

/** A What-If hypothetical account (no DB row; negative `id`, never colliding), with
 *  the defaults `contributionAccountInput` uses for a new real row. A type with no
 *  category of its own previews as Portfolio, outside every retirement answer;
 *  making it real asks. */
export function buildSandboxContribRow(
  addition: {
    personId: number;
    accountType: AccountCategory;
    contributionMethod: ContributionMethod;
    contributionValue: string;
  },
  syntheticId: number,
): ContribRowWithActiveFields {
  return {
    id: syntheticId,
    jobId: null,
    personId: addition.personId,
    accountType: addition.accountType,
    subType: null,
    label: null,
    trackedLabel: null,
    parentCategory:
      getParentCategory(addition.accountType) ?? PERF_CATEGORY_ALL,
    taxTreatment: getDefaultTaxTreatment(addition.accountType) as TaxTreatment,
    contributionMethod: addition.contributionMethod,
    contributionValue: addition.contributionValue,
    employerMatchType: "none",
    employerMatchValue: null,
    employerMatchRate: null,
    employerMaxMatchPct: null,
    employerMatchTaxTreatment: "pre_tax",
    hsaCoverageType: null,
    autoMaximize: false,
    isActive: true,
    ownership: "individual",
    performanceAccountId: null,
    targetAnnual: null,
    notes: null,
    isPayrollDeducted: null,
    fromBonus: false,
    priorYearContribAmount: "0",
    priorYearContribYear: null,
  };
}

/** paycheck_deductions row with a resolved amountPerPeriod attached. */
type DeductionRowWithActiveFields =
  typeof schema.paycheckDeductions.$inferSelect & {
    amountPerPeriod: string | number;
  };

/**
 * Apply a profile's deduction active fields (`{ "deductionId": { amountPerPeriod } }`):
 * a deduction with no entry has no amount and is excluded, not passed through as zero.
 */
export function applyDeductionActiveFields(
  deductions: (typeof schema.paycheckDeductions.$inferSelect)[],
  deductionActiveFields: Record<string, Record<string, unknown>>,
): DeductionRowWithActiveFields[] {
  return deductions
    .map((deduction): DeductionRowWithActiveFields | null => {
      const activeFields = deductionActiveFields[String(deduction.id)];
      if (!activeFields || activeFields.amountPerPeriod === undefined)
        return null;
      // Unconditional spread: amountPerPeriod isn't a `paycheck_deductions` column, so
      // pickEntityActiveFields's `field in deduction` filter would drop it.
      return { ...deduction, ...activeFields } as DeductionRowWithActiveFields;
    })
    .filter((d): d is DeductionRowWithActiveFields => d !== null);
}

/** The Contribution Profile a request runs on: the id given, else the active one; null only when
 *  none is active or the id is gone. Empty contributionActiveFields apply nothing. */
export async function fetchContributionProfile(
  db: Db,
  profileId: number | null | undefined,
): Promise<typeof schema.contributionProfiles.$inferSelect | null> {
  const id = profileId ?? (await activeProfileId(db, "contribution"));
  if (id === null) return null;
  const profiles = await db
    .select()
    .from(schema.contributionProfiles)
    .where(eq(schema.contributionProfiles.id, id));
  return profiles[0] ?? null;
}

/** Load a profile by ID and apply its active fields: contribs (+ deductions when
 *  `allDeductions` is passed) and jobs merged with the caller's `salaryProfileActiveMap`.
 *  With none active (or the row gone) no contribution resolves; an entry or match that can't be
 *  used stops the page. */
export async function loadAndApplyContribProfile(
  db: Db,
  profileId: number | undefined | null,
  allContribs: ReadContributionRow[],
  allJobs: (typeof schema.jobs.$inferSelect)[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
  allDeductions?: (typeof schema.paycheckDeductions.$inferSelect)[],
) {
  const profile = await fetchContributionProfile(db, profileId);
  const applied = applyContribProfileRow(
    profile,
    allContribs,
    allJobs,
    salaryProfileActiveMap,
    allDeductions,
  );
  await refuseContributionProblems(db, profile, applied.contribs);
  return { ...applied, profile };
}

/** Synchronous `loadAndApplyContribProfile` for an already-fetched profile row (no DB). */
export function applyContribProfileRow(
  profile: typeof schema.contributionProfiles.$inferSelect | null | undefined,
  allContribs: ReadContributionRow[],
  allJobs: (typeof schema.jobs.$inferSelect)[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
  allDeductions?: (typeof schema.paycheckDeductions.$inferSelect)[],
): {
  contribs: ContribRowWithActiveFields[];
  jobs: ReturnType<
    typeof mergeSalaryProfileJobFields<(typeof allJobs)[number]>
  >;
  deductions: DeductionRowWithActiveFields[];
  contribActiveFields: Record<string, Record<string, unknown>>;
  unreadable: ReturnType<typeof readContributionActiveFields>["unreadable"];
} {
  const jobs = mergeSalaryProfileJobFields(allJobs, salaryProfileActiveMap);
  if (!profile) {
    // No profile at all: nothing resolves (same "no fallback" rule as a
    // profile with empty active fields; accounts and deductions have no live value).
    return {
      contribs: applyContribActiveFields(allContribs, {}),
      jobs,
      deductions: [],
      contribActiveFields: {},
      unreadable: { root: false, buckets: [], entries: [] },
    };
  }
  const activeFieldsRoot = readContributionActiveFields(
    profile.contributionActiveFields,
    profile.id,
  );
  const contribActiveFields = activeFieldsRoot.contributionAccounts;
  const contribs = applyContribActiveFields(allContribs, contribActiveFields);
  const deductions = allDeductions
    ? applyDeductionActiveFields(allDeductions, activeFieldsRoot.deductions)
    : [];
  const { unreadable } = activeFieldsRoot;
  return { contribs, jobs, deductions, contribActiveFields, unreadable };
}
