/** The contributions of an engine fixture that states its saving as a share of pay. */
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type {
  ContributionSpec,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import {
  getAllCategories,
  getAccountTypeConfig,
  getRothFraction,
  isRetirementMoney,
  type AccountCategory,
  type ParentCategory,
} from "@/lib/config/account-types";
import { TAX_TREATMENT_TO_TAX_TYPE } from "@/lib/config/tax-treatment-buckets";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";

/** The saving a fixture states: its pay, its rate, and year 0's amounts where it gives them. */
export type SavingSource = Pick<
  ProjectionInput,
  | "salaryByPerson"
  | "accumulationDefaults"
  | "employerMatchRateByCategory"
  | "baseYearContributions"
  | "baseYearEmployerMatch"
> & {
  /** What share of the rate's money each account type takes. */
  splits: Partial<Record<AccountCategory, number>>;
};

/** Above the ids tests write by hand. */
const FIRST_ID = 900_001;

/** One tax side of an account type, as a share of pay. */
type Row = Pick<ContributionSpec, "category" | "taxTreatment" | "value">;

/** The household's yearly pay: its earners' added. */
export const totalPayOf = (
  salaryByPerson: ProjectionInput["salaryByPerson"],
): number => sumBy(Object.values(salaryByPerson), (pay) => pay);

/** Each account type's share of pay: year 0's own amounts, else the rate split over the types.
 *  A type that takes both kinds gives a Traditional row and a Roth row. */
function rowsOf(source: SavingSource): Row[] {
  const { accumulationDefaults, baseYearContributions } = source;
  const pay = totalPayOf(source.salaryByPerson);
  return getAllCategories().flatMap((category): Row[] => {
    const share = baseYearContributions
      ? safeDivide(baseYearContributions[category] ?? 0, pay, 0)
      : accumulationDefaults.contributionRate * (source.splits[category] ?? 0);
    const type = getAccountTypeConfig(category);
    const rows: Row[] = type.supportsRothSplit
      ? (["pre_tax", "tax_free"] as const).map((taxTreatment) => {
          const roth = getRothFraction(
            category,
            accumulationDefaults.taxSplits,
          );
          const part = taxTreatment === "tax_free" ? roth : 1 - roth;
          return { category, taxTreatment, value: share * part };
        })
      : [
          {
            category,
            taxTreatment: category === "hsa" ? "hsa" : "after_tax",
            value: share,
          },
        ];
    return rows.filter((row) => row.value > 0);
  });
}

/** The held Retirement account a row pays: one with a part of its tax type first; `undefined` with
 *  none the person can use. */
function accountFor(
  row: Row,
  personId: number,
  held: readonly IndividualAccountInput[],
) {
  const usable = held.filter(
    (ia) =>
      ia.category === row.category &&
      ia.performanceAccountId != null &&
      isRetirementMoney(ia.parentCategory) &&
      (ia.ownerPersonId == null || ia.ownerPersonId === personId),
  );
  const taxType = TAX_TREATMENT_TO_TAX_TYPE[row.taxTreatment];
  return usable.find((ia) => ia.taxType === taxType) ?? usable[0];
}

/** `input` saving `rate` of pay, all of it to its brokerage. */
export function savingToBrokerage(
  input: ProjectionInput,
  rate: number,
): ProjectionInput {
  const saving = {
    ...input,
    accumulationDefaults: {
      ...input.accumulationDefaults,
      contributionRate: rate,
    },
  };
  return {
    ...saving,
    contributionSpecs: savingSpecs(
      { ...saving, splits: { brokerage: 1 } },
      input.individualAccounts,
    ),
  };
}

/**
 * Percent-of-pay contributions for each earner, as the paycheck page would hold them, from a
 * fixture's saving rate. `held` is the fixture's accounts; null when the run has only synthetic
 * parts, which the rows then pay (`syntheticParents` says whose money each type's part holds).
 */
export function savingSpecs(
  source: SavingSource,
  held: readonly IndividualAccountInput[] | null,
  syntheticParents?: Partial<Record<AccountCategory, ParentCategory>>,
): ContributionSpec[] {
  const rows = rowsOf(source);
  const pay = Object.entries(source.salaryByPerson).map(
    ([id, own]) => [Number(id), own] as const,
  );
  const total = totalPayOf(source.salaryByPerson);
  const firstOf = (category: AccountCategory) =>
    rows.findIndex((row) => row.category === category);
  const matched = (category: AccountCategory) =>
    source.employerMatchRateByCategory[category] > 0 ||
    (source.baseYearEmployerMatch?.[category] ?? 0) > 0;
  return pay.flatMap(([personId, salary], p) =>
    rows.map((row, i): ContributionSpec => {
      const account = held && accountFor(row, personId, held);
      const salaryFraction = safeDivide(salary, total, 0);
      return {
        ...row,
        name: `Fixture ${row.category} ${row.taxTreatment}`,
        method: "percent_of_salary",
        salaryFraction,
        baseAnnual: roundToCents(row.value * salary),
        personId,
        contributionAccountId: FIRST_ID + p * rows.length + i,
        account: !held
          ? { kind: "synthetic" }
          : account?.performanceAccountId != null
            ? {
                kind: "performance",
                performanceAccountId: account.performanceAccountId,
              }
            : { kind: "unlinked" },
        parentCategory:
          account?.parentCategory ?? syntheticParents?.[row.category],
        // A type's employer money is its first row's, by each earner's pay.
        ...(matched(row.category) && firstOf(row.category) === i
          ? { employerShare: salaryFraction }
          : {}),
      };
    }),
  );
}
