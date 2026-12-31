/** The record a year's close keeps of what can't be rebuilt later: read from the pages' own
 *  readings before the close's transaction, and saved inside it. */
import { isKnownCategory } from "@/lib/config/account-types";
import type { Db, DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import type { YearCloseRecord } from "@/lib/db/shapes/year-close-record";
import { log } from "@/lib/logger";
import { getIncompleteContribAccountIds } from "@/lib/pure/contributions/profile-fields";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import {
  recordedMatchTerms,
  recordedTakeHome,
  recordedTargetMix,
  recordedVerdict,
  yearGetsCloseRecord,
} from "@/lib/pure/net-worth/year-close-record";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { listTrackedAccounts } from "@/server/data/account-names";
import { activeProfileNames } from "@/server/data/active-profile-names";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import type { RequestScope } from "@/server/data/request-scope";
import { contributionAccountName } from "@/server/services/contributions/account-name";
import { fetchContributionProfile } from "@/server/services/contributions/profile";
import { loadPaycheckData } from "@/server/services/paycheck/paycheck-setup";
import { computePaycheckSummary } from "@/server/services/paycheck/summary";
import { assetMixReading } from "@/server/services/readings/asset-mix";
import { planVerdictReading } from "@/server/services/readings/plan-verdict";
import { StoredValuesRefused } from "@/server/services/stored-values/refusal";

type Ctx = { db: Db; scope: RequestScope };

/** `read`'s part, or `failed` with the error logged: no part stops the close, except a saved value
 *  an admin can set again first, since a closed year never records the part later. */
async function partOf<Part>(
  part: keyof YearCloseRecord,
  read: () => Promise<Part>,
): Promise<Part | { status: "notRecorded"; reason: "failed" }> {
  let kept: Part | { status: "notRecorded"; reason: "failed" } = {
    status: "notRecorded",
    reason: "failed",
  };
  try {
    kept = await read();
  } catch (cause) {
    if (cause instanceof StoredValuesRefused) throw cause;
    log("error", "year_close_record_part_failed", {
      part,
      error: String(cause),
    });
  }
  return kept;
}

/** The match terms in the active Contribution Profile for the jobs held on the scope's day. */
async function matchTerms(
  ctx: Ctx,
  pricedFor: string,
): Promise<YearCloseRecord["matchTerms"]> {
  const { db, scope } = ctx;
  if ((await fetchContributionProfile(db, null)) === null)
    return { status: "notRecorded", reason: "notSetUp" };
  const data = await loadPaycheckData(ctx, undefined);
  const { unknown } = await getActiveContributionAccountsByType(
    scope,
    scope.asOf,
  );
  const { root, buckets, entries } = data.profileResult.unreadable;
  const accounts = await listTrackedAccounts(scope);
  const live = {
    performanceAccountsById: new Map(accounts.map((a) => [a.id, a])),
    jobs: data.allJobs,
  };
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const held = new Map(
    filterActiveJobs(data.effectiveJobs, data.asOfDate).map((j) => [
      j.id,
      j.personId,
    ]),
  );
  const counts = ({ jobId }: { jobId: number | null }) =>
    jobId === null || held.has(jobId);
  const notSet = getIncompleteContribAccountIds(
    data.allContributions.filter(counts),
    data.accountActiveFields,
  );
  return recordedMatchTerms(
    data.effectiveContributions.filter(counts).flatMap((row) => {
      const { accountType, jobId } = row;
      if (!isKnownCategory(accountType)) return [];
      const jobOwner = jobId === null ? null : held.get(jobId);
      const owner = row.personId ?? jobOwner ?? null;
      return [
        {
          ...row,
          accountType,
          account: contributionAccountName(row, live, names),
          person: owner === null ? null : (names.get(owner) ?? null),
        },
      ];
    }),
    {
      pricedFor,
      complete:
        unknown.length === 0 &&
        notSet.length === 0 &&
        !root &&
        !buckets.includes("contributionAccounts") &&
        !entries.some((entry) => entry.bucket === "contributionAccounts"),
    },
  );
}

/** What closing `year` records, or null for a year that is neither in progress nor the one just
 *  ended: today's plan and pay say nothing about it. Pay and match read Dec 31 of an ended year. */
export async function loadYearCloseRecord(
  ctx: Ctx,
  year: number,
): Promise<YearCloseRecord | null> {
  const { db, scope } = ctx;
  const thisYear = scope.asOf.getFullYear();
  if (!yearGetsCloseRecord(year, thisYear)) return null;
  // Closing on Dec 31 itself says the year is done, so pay counts the money recorded, as in January.
  // The verdict stays the Retirement page's of that day, which still counts the plan: read on
  // another basis, it would never find the Simulation the page ran.
  const hasYearEnded = scope.today >= `${year}-12-31`;
  const asOf = hasYearEnded ? new Date(year, 11, 31) : scope.asOf;
  const today = calendarDateOf(asOf);
  const payCtx = { db, scope: { ...scope, asOf, today, hasYearEnded } };

  const profiles = await partOf("profiles", () => activeProfileNames(db));
  return {
    profiles: "status" in profiles ? null : profiles,
    verdict: await partOf("verdict", async () => {
      const reading = await planVerdictReading(ctx);
      return recordedVerdict(reading, reading.run);
    }),
    targetMix: await partOf("targetMix", async () =>
      recordedTargetMix(await assetMixReading(db, scope.asOf, scope)),
    ),
    matchTerms: await partOf("matchTerms", () => matchTerms(payCtx, today)),
    takeHome: await partOf("takeHome", async () =>
      recordedTakeHome(await computePaycheckSummary(payCtx, undefined), today),
    ),
  };
}

/** Closes the year: its row, with what the close recorded and the day, or neither. */
export async function saveYearCloseRecord(
  tx: DbOrTx,
  year: number,
  today: string,
  record: YearCloseRecord | null,
): Promise<void> {
  await tx.insert(schema.yearCloseRecords).values({
    year,
    recordedOn: record === null ? null : today,
    record,
  });
}
