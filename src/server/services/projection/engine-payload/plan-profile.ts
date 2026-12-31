/**
 * The engine payload's first step: the Retirement Profile the plan runs on, the day it starts, and
 * the returns it files.
 */
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { isEndedYearsLastDay } from "@/lib/pure/paycheck/year-read-on";
import {
  readProfileFilingStatus,
  retirementFilingStatus,
  workingYearsFilingStatus,
} from "@/lib/pure/tax/filing-status";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import {
  resolveRetirementProfileIdFrom,
  pickProfileSettingsRow,
} from "@/lib/pure/household/retirement-profile";
import {
  resolveTaxYear,
  workingYearReturnOf,
} from "@/lib/pure/tax/resolve-tax-year";
import type { WhatIfPayloadOptions } from "@/lib/pure/retirement/what-if";
import { readStoredInflation } from "@/lib/db/stored-inflation-rate";
import type { Reads } from "@/server/data/request-scope";
import type { RetirementData } from "./load";
import { activeProfileRows } from "./settings-for";

/** What a caller picks for a plan; the saved settings are untouched. */
export type EnginePayloadOptions = {
  asOf: Date;
  accumulationBudgetProfileId?: number;
  accumulationBudgetColumn?: number;
  accumulationExpenseOverride?: number;
  /** View a non-active retirement profile, like the profile ids `data` was read under. An id
   *  that names no profile is ignored (the active-profile resolution applies). */
  retirementProfileId?: number;
  reads?: Reads;
} & WhatIfPayloadOptions;

/** The profile's rows, dates and tax years; null when the household has no primary person or no
 *  settings row, so there is no plan to run. */
export function planProfileOf(
  data: RetirementData,
  opts: EnginePayloadOptions,
) {
  const { retProfiles: profiles, allAppSettings } = data;
  const primaryPerson = getPrimaryPerson(data.people);
  if (!primaryPerson) return null;

  // Household assumptions come from the active profile's row, so profiles are swappable.
  const activeProfileId =
    opts.retirementProfileId != null &&
    profiles.some((profile) => profile.id === opts.retirementProfileId)
      ? opts.retirementProfileId
      : resolveRetirementProfileIdFrom(allAppSettings, profiles);
  // The primary person's row in the profile: each person's row has its own copy of the
  // household columns, and the copies can disagree.
  const settings = readStoredInflation(
    pickProfileSettingsRow(data.retSettings, activeProfileId, primaryPerson.id),
  );
  if (!settings) return null;
  // The household person's per-person row: the ages a person with none reads.
  const profileRows = activeProfileRows(
    data.retProfilePeople.filter((row) => row.profileId === activeProfileId),
    settings.personId,
  );
  if (!profileRows) return null;

  // This year's return, which working years file too, and retirement years' (the profile's, or
  // "Auto": this year's). Nothing known: null, and the payload is not configured
  // (`no_filing_status`).
  const profileStatus = readProfileFilingStatus(settings.filingStatus).value;
  const thisYearFiling = thisYearFilingStatus(allAppSettings, profileStatus);
  const filingStatus = retirementFilingStatus(
    profileStatus,
    thisYearFiling.status,
  );
  // The plan's "as of": a selected snapshot's calendar day (local), else opts.asOf.
  const asOfDate = data.snapshotData?.snapshot.snapshotDate
    ? parseLocalDateOnly(data.snapshotData.snapshot.snapshotDate)
    : opts.asOf;
  const currentYear = asOfDate.getFullYear();
  // In January the latest snapshot can still be December 31's.
  const hasYearEnded = isEndedYearsLastDay(
    calendarDateOf(asOfDate),
    calendarDateOf(opts.asOf),
  );
  const taxYearOn = (status: typeof filingStatus) =>
    resolveTaxYear(
      status,
      profiles,
      activeProfileId,
      data.allTaxParams,
      data.allLimits,
      data.allTaxBrackets,
      data.allLtcgBrackets,
      data.allIrmaaBrackets,
      currentYear,
      data.rateTables,
    );
  return {
    primaryPerson,
    activeProfileId,
    /** The profile itself: the row the settings belong to. */
    viewedProfile: profiles.find(
      (profile) => profile.id === settings.profileId,
    ),
    settings,
    /** The profile's salary changes by year. */
    salaryOverrideRows: data.salaryOverrideRows.filter(
      (row) => row.profileId === activeProfileId,
    ),
    profileRows,
    profileStatus,
    thisYearFiling,
    filingStatus,
    asOfDate,
    currentYear,
    hasYearEnded,
    taxYear: taxYearOn(filingStatus),
    workingYearReturn: workingYearReturnOf(
      workingYearsFilingStatus(thisYearFiling.status),
      filingStatus,
      taxYearOn,
    ),
  };
}

export type PlanProfile = NonNullable<ReturnType<typeof planProfileOf>>;
