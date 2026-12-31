/** Each earner's paycheck input as the Paycheck page builds it: what a gap year's take-home reads. */
import type { Db } from "@/lib/db";
import { salaryOfAllJobs } from "@/lib/pure/household/job-pay";
import type {
  EarnerPaychecks,
  PaycheckInput,
} from "@/lib/pure/paycheck/paycheck.types";
import { sumBy } from "@/lib/utils/math";
import { readsOf, type Reads } from "@/server/data/request-scope";
import {
  jobPaycheckSetup,
  loadPaycheckData,
  type PaycheckData,
} from "@/server/services/paycheck/paycheck-setup";

/** The Paycheck page's data on the payload's profiles: no What-If, the as-of year's tables.
 *  `reads`: the request's, so the page's paycheck summary shares the rows. `hasYearEnded`: `asOf` is
 *  the last day of a year that is over today. */
export function payloadPaycheckData(
  db: Db,
  asOf: Date,
  {
    readUnder: { contributionProfileId, salaryProfileId },
  }: {
    readUnder: { contributionProfileId?: number; salaryProfileId?: number };
  },
  {
    reads: { load, share } = readsOf(db),
    hasYearEnded = false,
  }: { reads?: Reads; hasYearEnded?: boolean } = {},
) {
  return loadPaycheckData(
    { db, scope: { asOf, hasYearEnded, load, share } },
    { contributionProfileId, salaryProfileId },
  );
}

/** Each earner's paycheck input (their first job today, `todaysJobs`, at the pay of all of them; same
 *  profiles, no What-If, the formula bonus), its limits' year and its withholding tables' year,
 *  which later years grow each from. A job matching no withholding table is left out: the engine names it. */
export function earnerPaychecks(
  data: PaycheckData,
  jobSalaries: readonly {
    job: { id: number; personId: number };
    totalComp: number;
  }[],
): EarnerPaychecks {
  const byPerson: Record<number, PaycheckInput> = {};
  for (const personId of new Set(jobSalaries.map((js) => js.job.personId))) {
    const own = jobSalaries.filter((js) => js.job.personId === personId);
    const first = own[0]!;
    const job = data.effectiveJobs.find((j) => j.id === first.job.id);
    const person = data.people.find((p) => p.id === personId);
    if (!job || !person) continue;
    // The current job with no What-If input: the Paycheck page's own setup.
    const setup = jobPaycheckSetup(data, job, person, { sandbox: true });
    if (!setup) continue;
    const { paycheckInput } = setup;
    byPerson[personId] = {
      ...paycheckInput,
      annualSalary: salaryOfAllJobs(paycheckInput.annualSalary, {
        first: first.totalComp,
        all: sumBy(own, (js) => js.totalComp),
      }),
      bonusOverride: null,
    };
  }
  return {
    childBirthYears: data.capHousehold.childBirthYears,
    taxYear: data.taxYear,
    withholdingYear: data.resolvedTax?.sectionYears.withholding ?? undefined,
    byPerson,
  };
}
