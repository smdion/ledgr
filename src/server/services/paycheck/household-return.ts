/** This year's household return, as the Taxes page shows it. */
import type * as schema from "@/lib/db/schema";
import { isKnownCategory, isPreTaxTreatment } from "@/lib/config/account-types";
import {
  filingRules,
  parseReturnFilingStatus,
} from "@/lib/config/filing-status";
import type { loadCapHousehold } from "@/server/services/contributions/cap-household";
import { reachesAgeRule } from "@/lib/pure/household/age";
import type { PaycheckData } from "@/server/services/paycheck/paycheck-setup";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import { heldInYear } from "@/lib/pure/contributions/job-in-year";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { calendarYear } from "@/lib/utils/date";
import { medicareLiabilityKey } from "@/lib/config/tax-params";
import { childTaxCreditOf } from "@/lib/pure/tax/child-tax-credit";
import {
  iraDeductionOf,
  type IraDeductionRow,
} from "@/lib/pure/tax/ira-deduction";
import { returnDeductionTerms } from "@/lib/pure/tax/return-deductions";
import { returnPersonIds } from "@/lib/pure/tax/return-people";
import { returnTaxTables } from "@/lib/pure/tax/return-tax-tables";
import { calculateHouseholdTax } from "@/lib/pure/tax/tax";
import { requireLimit } from "@/lib/pure/tax/tax-limits";
import { withholdingShortfallNote } from "@/lib/pure/paycheck/withholding-shortfall";
import { sumBy } from "@/lib/utils/math";

type Earnings = Parameters<
  typeof calculateHouseholdTax
>[0]["people"][number] & { federalWithheld: number };

/** The year's money per contribution account, as the IRA deduction reads it: everyone's own
 *  accounts and those of each job held in the year, ended ones too. */
export const iraDeductionRows = (
  data: Pick<
    PaycheckData,
    | "effectiveContributions"
    | "contributionYearMoney"
    | "effectiveJobs"
    | "pricedYear"
  >,
) =>
  deductionRows(
    data.effectiveContributions,
    data.contributionYearMoney(),
    data.effectiveJobs.filter((j) => heldInYear(j, data.pricedYear)),
  );

/** The same for the Projected view: its plan's money, in the jobs held today. */
export const projectedDeductionRows = (
  data: Pick<
    PaycheckData,
    "projectedContributions" | "effectiveJobs" | "asOfDate"
  >,
) =>
  deductionRows(
    data.projectedContributions.rows,
    data.projectedContributions.yearMoney(),
    filterActiveJobs(data.effectiveJobs, data.asOfDate),
  );

function deductionRows(
  contributions: PaycheckData["effectiveContributions"],
  yearMoney: ReturnType<PaycheckData["contributionYearMoney"]>,
  jobs: readonly { id: number }[],
): IraDeductionRow[] {
  const held = new Set(jobs.map((j) => j.id));
  return contributions
    .filter((c) => c.jobId === null || held.has(c.jobId))
    .flatMap((c) => {
      const { accountType, personId } = c;
      if (!isKnownCategory(accountType)) return [];
      const { employee, match } = yearMoney.get(c.id)!;
      const { fromBank } = c;
      const row = {
        personId,
        accountType,
        preTax: isPreTaxTreatment(c.taxTreatment),
        leftOutOfWages: isPaidThroughPayroll(c),
        employee,
        employer: match,
      };
      if (!fromBank) return [row];
      // Wages still hold what came from the bank, so the return may deduct it.
      return [
        { ...row, employee: employee - fromBank },
        { ...row, leftOutOfWages: false, employee: fromBank, employer: 0 },
      ];
    });
}

/** Federal tax on the earners' combined wages under the return's filing status, with the 65+
 *  deductions of the people on it (ages and the senior deduction's window in the year being
 *  priced, not the tables'), the Traditional IRA deduction and the child tax credit, FICA per
 *  person; null without that status's rate table. */
export function householdReturnTax(
  results: {
    person: Pick<
      typeof schema.people.$inferSelect,
      "id" | "dateOfBirth" | "isPrimaryUser"
    >;
    earnings: Earnings | null;
  }[],
  /** The return's status, and who files it when it's a one-person return (null: the primary person). */
  household: Awaited<ReturnType<typeof loadCapHousehold>>,
  /** Each contribution account's money in the year being priced (iraDeductionRows). */
  contributions: readonly IraDeductionRow[],
  rateTableOf: PaycheckData["rateTableOf"],
  limitsRecord: Record<string, number>,
  /** The year being priced, and the one the earners' checks are in. */
  { pricedYear, asOfYear }: { pricedYear: number; asOfYear: number },
) {
  const status = parseReturnFilingStatus(household.filingStatus);
  if (!status) return null;
  const row = filingRules(status).survivorRow;
  const rateTable = rateTableOf(row);
  if (!rateTable) return null;
  // The return's people 65+ in the year being priced (a one-person return: its filer).
  const people = results.map((r) => r.person);
  const onReturn = returnPersonIds(status, household.people, [
    household.returnFilerId,
    getPrimaryPerson(people)?.id,
  ]);
  const over65 = people.filter(
    (p) =>
      onReturn.includes(p.id) &&
      reachesAgeRule(calendarYear(p.dateOfBirth), "taxAge65", pricedYear),
  ).length;
  const earners = results.flatMap(({ person, earnings }) =>
    earnings ? [{ personId: person.id, earnings }] : [],
  );
  const { childBirthYears } = household;
  const tax = calculateHouseholdTax({
    people: earners.map((e) => e.earnings),
    taxBrackets: returnTaxTables(rateTable, row, limitsRecord),
    medicareLiabilityThreshold: requireLimit(
      limitsRecord,
      medicareLiabilityKey(status),
    ),
    ageDeductions: {
      terms: returnDeductionTerms(limitsRecord, status),
      over65,
      year: pricedYear,
    },
    iraDeductionOn: iraDeductionOf(contributions, {
      ...household,
      filingStatus: status,
    }),
    ...(childBirthYears && {
      childTaxCreditOn: childTaxCreditOf(childBirthYears, {
        year: pricedYear,
        filingStatus: status,
        limits: limitsRecord,
      }),
    }),
  });
  // Withholding compares only with this year's tax, on a return every earner is on.
  const comparable =
    pricedYear === asOfYear &&
    earners.every((e) => onReturn.includes(e.personId));
  const shortfall = comparable
    ? withholdingShortfallNote(
        sumBy(earners, (e) => e.earnings.federalWithheld),
        tax.federalTax,
        { childrenEntered: childBirthYears !== null },
      )
    : null;
  return shortfall ? { ...tax, warnings: [...tax.warnings, shortfall] } : tax;
}
