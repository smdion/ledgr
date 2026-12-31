import type {
  CappedRowFields,
  CapPassRow,
} from "@/lib/pure/contributions/cap-pass";
import type { CapJob, JobYearPay } from "@/lib/pure/contributions/job-year-pay";
import {
  capOnYearJobs,
  type RowPay,
  yearSteps,
} from "@/lib/pure/contributions/year-job-shares";
import { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import {
  type PayInput,
  todaysPayByYear,
  type YearPay,
} from "@/lib/pure/engine";
import type { ProfileSwitch } from "@/lib/pure/engine/types";
import { safeDivide } from "@/lib/utils/math";
import { FALLBACK_CONTRIBUTION_RATE } from "@/lib/constants";
import { retirementContributions } from "@/lib/pure/contributions/retirement-contributions";

type RowsDataArgs = Parameters<typeof buildProfileContribData>;

/** A year's pay as its contribution rows read it (`RowPay`). */
export const rowPayOf = ({ jobsPay, jobsPayHeld }: YearPay): RowPay => ({
  total: jobsPay.total,
  held: jobsPayHeld,
  byPerson: jobsPay.byPerson,
});

/** The household a profile's yearly steps are capped for. */
export type ProfileStepsHousehold = Omit<
  Parameters<typeof capOnYearJobs>[1],
  "taxYear" | "withdrawalsStartYear" | "paidByHand"
>;

/**
 * A profile's rows on each year's jobs, capped at the IRS limits at that year's ages
 * (`capOnYearJobs`), as the engine's switches: the first year of `years`, then each year whose
 * rows, money or pay differ. Limits and pay stay today's; the engine grows both and caps the
 * growth (capSpecs). `payInput`'s jobs are at the profile's own pay.
 */
export function profileYearSteps<
  R extends CapPassRow & Omit<RowsDataArgs[0][number], keyof CappedRowFields>,
>(
  rows: readonly R[],
  on: { jobs: readonly CapJob[]; pays: readonly JobYearPay[] },
  household: ProfileStepsHousehold,
  payInput: PayInput,
  years: { from: number; through: number },
  rowsContext: RowsDataArgs[3],
): ProfileSwitch[] {
  const payIn = todaysPayByYear(payInput);
  const { withdrawalsStartYear } = payInput;
  const steps = yearSteps(
    (taxYear) => {
      const pay = payIn(taxYear);
      const { paidByHand } = pay;
      const year = { ...household, taxYear, withdrawalsStartYear, paidByHand };
      const onJobs = capOnYearJobs(rows, year, on.jobs, on.pays);
      return { ...onJobs, pay: rowPayOf(pay) };
    },
    years.from,
    years.through,
  );
  return steps.map((step) => profileSwitchFrom(step, rowsContext));
}

/** The engine's switch to a profile's capped rows from `year`: its specs,
 *  match and retirement contribution rate on that profile's pay. */
function profileSwitchFrom(
  step: {
    year: number;
    capped: RowsDataArgs[0];
    activeJobs: RowsDataArgs[1];
    jobSalaries: RowsDataArgs[2];
    pay: RowPay;
  },
  rowsContext: RowsDataArgs[3],
): ProfileSwitch {
  const { year, capped, activeJobs, jobSalaries, pay } = step;
  const data = buildProfileContribData(
    capped,
    activeJobs,
    jobSalaries,
    rowsContext,
    pay,
  );

  // Rate ceiling for the switched profile, on retirement contributions only: their share of the
  // pay of the people at work (0 with nobody at work, or with no contributions, whatever pay a
  // salary change adds later); the fallback only when there are contributions and no pay.
  const { contributionSpecs } = data;
  const contributionRate =
    pay.total > 0 || contributionSpecs.length === 0
      ? safeDivide(retirementContributions(contributionSpecs), pay.held, 0)
      : FALLBACK_CONTRIBUTION_RATE;

  return {
    year,
    contributionSpecs,
    employerMatchRateByCategory: data.employerMatchRateByCategory,
    baseYearContributions: data.baseYearContributions,
    baseYearEmployerMatch: data.baseYearEmployerMatch,
    contributionRate,
    retirementOnly: data.retirementOnly,
  };
}

/** A profile's age step as of `year`: the latest step by then, moved to
 *  start at `year`. Step 0 is the projection's first year, so none before it. */
export function ageStepAt(
  steps: readonly ProfileSwitch[],
  year: number,
): ProfileSwitch {
  const step = steps.filter((s) => s.year <= year).at(-1);
  if (!step) throw new Error(`No age step by ${year}`);
  return { ...step, year };
}
