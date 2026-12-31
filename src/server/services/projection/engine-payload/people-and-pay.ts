/** The engine payload's second step: the people the plan is for, their jobs, their pay and their dates. */
import {
  householdTimeline,
  planEndAge,
  planWithdrawalsStartAge,
  stopsWorkingYear,
  withLastDays,
} from "@/lib/pure/household/household-timeline";
import { plannedJobs, todaysJobs } from "@/lib/pure/household/profiles";
import type { Db } from "@/lib/db";
import type { Reads } from "@/server/data/request-scope";
import type { applyProfiles, RetirementData } from "./load";
import { payloadJobYears } from "./job-years";
import { payByJob, planJobsOn, salariesByPerson } from "./pay";
import { payloadPaycheckData } from "./paychecks";
import type { PlanProfile } from "./plan-profile";
import { perPersonSettingsFor } from "./settings-for";

type AppliedProfiles = Awaited<ReturnType<typeof applyProfiles>>;

export async function planPeopleAndPay(
  db: Db,
  data: RetirementData,
  profile: PlanProfile,
  applied: Pick<AppliedProfiles, "patchedJobs" | "salaryProfileActiveMap">,
  on: { today: Date; retirementAgeDelta?: number | undefined; reads: Reads },
) {
  const { primaryPerson, asOfDate, currentYear, hasYearEnded } = profile;
  const { patchedJobs, salaryProfileActiveMap } = applied;
  const { today, reads } = on;

  const heldJobs = plannedJobs(patchedJobs, today);
  const {
    perPersonSettings: typedSettings,
    enginePeople,
    notes: peopleNotes,
    householdPerson,
  } = perPersonSettingsFor(data.people, profile.profileRows, {
    status: profile.thisYearFiling.status,
    jobs: heldJobs,
    year: currentYear,
    retirementAgeDelta: on.retirementAgeDelta,
  });

  // The jobs the plan pays, each between its own dates, read against today (the balances are the
  // snapshot's), and the ones that are each person's pay today.
  const planned = withLastDays(heldJobs, typedSettings);
  const perPersonSettings = typedSettings.map((person) => ({
    ...person,
    stopsWorkingYear: stopsWorkingYear(person, planned),
  }));
  const activeJobs = todaysJobs(planned, today);
  // Every date in the plan, from each person's own age and dates.
  const timeline = householdTimeline({
    people: perPersonSettings,
    primaryPersonId: primaryPerson.id,
    jobs: planned,
    baseYear: currentYear,
  });
  const planDates = { ...timeline, asOfDate };

  const paycheckData = await payloadPaycheckData(db, asOfDate, data, {
    reads,
    hasYearEnded,
  });
  const years = payloadJobYears(
    planned,
    patchedJobs,
    {
      withdrawalsStartYear: timeline.withdrawalsStartYear,
      asOf: asOfDate,
      today,
    },
    salaryProfileActiveMap,
    { ...data, paycheckData },
  );
  const { jobSalaries, plannedSalaries, totalCompensation, endedThisYear } =
    payByJob(
      { activeJobs, planned, patchedJobs, today },
      salaryProfileActiveMap,
      currentYear,
    );
  const {
    salaryByPerson,
    enginePay,
    profileSwitchOverrides,
    perPersonSalaryOverrides,
  } = salariesByPerson(jobSalaries, primaryPerson, profile.salaryOverrideRows);

  return {
    perPersonSettings,
    enginePeople,
    peopleNotes,
    householdPerson,
    planned,
    activeJobs,
    timeline,
    planDates,
    age: timeline.currentAge,
    // The plan's ages (the primary person's): rows carry these, so a page
    // finding the retirement year by age reads the same year the engine does.
    planWithdrawalsStartAge: planWithdrawalsStartAge(planDates),
    planEndAge: planEndAge(planDates),
    paycheckData,
    years,
    jobSalaries,
    plannedSalaries,
    totalCompensation,
    endedThisYear,
    salaryByPerson,
    salaryProfileActiveMap,
    /** The "Changes by year" rows that name a profile. */
    profileSwitchOverrides,
    /** What each plan year's pay is read from, here and in the engine. */
    payInput: {
      asOfDate,
      withdrawalsStartYear: timeline.withdrawalsStartYear,
      retirementYearByPerson: timeline.retirementYearByPerson,
      ...years.splitMonths,
      jobs: planJobsOn(
        planned,
        salaryProfileActiveMap,
        currentYear,
        years.otherWages,
      ),
      salaryByPerson: enginePay,
      perPersonSalaryOverrides,
    },
  };
}

export type PeopleAndPay = Awaited<ReturnType<typeof planPeopleAndPay>>;
