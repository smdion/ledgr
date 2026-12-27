/** Tax Buckets' "now" view: the breakdown, each account's early access, and
 *  the snapshot rows left out for an unknown account type. */
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { calendarYear } from "@/lib/utils/date";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { listJobAccountLinks } from "@/server/data/contribution-accounts";
import { listJobs } from "@/server/data/people";
import { listAccountBasis } from "@/server/data/performance-rows";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { computeTaxBucketBreakdown } from "@/lib/pure/accounts/tax-buckets/tax-buckets";
import { computeTaxBucketAnalysis } from "@/lib/pure/accounts/tax-buckets/tax-bucket-analysis";
import {
  unknownTypeNote,
  unknownTypeRows,
} from "@/lib/pure/accounts/tax-buckets/unknown-type-rows";
import { earlyAccessInputs } from "@/server/services/tax/early-access-inputs";
import { goneOwnerNotes } from "@/lib/pure/investments/gone-rows";
import { missingRothBasisNotes } from "@/lib/pure/accounts/basis-consistency";

/** Real current-state tax-bucket breakdown from the latest snapshot, with
 *  Rule of 55 / Roth-basis-driven penalty-free/tax-free flags per account. */
export async function taxBucketBreakdown(db: DbOrTx, asOf: Date) {
  return taxBucketView(await loadTaxBuckets(db, asOf));
}

/** Tax Buckets' "now" view of one load. */
export function taxBucketView({
  breakdown,
  analysis,
  people,
  snapshotData,
}: Awaited<ReturnType<typeof loadTaxBuckets>>) {
  return {
    portfolioByTaxType: breakdown.portfolioByTaxType,
    accounts: analysis,
    // Left out of both views, each noted as the projection notes it.
    unknownTypeNotes: unknownTypeRows(snapshotData?.accounts ?? [], people).map(
      unknownTypeNote,
    ),
    // An owner not among the people counts as no owner in both views.
    ownerNotes: goneOwnerNotes(
      // An entry's displayName is its whole name, label included.
      analysis.map((a) => ({ ...a, label: null })),
      new Map(people.map((p) => [p.id, p.name])),
    ),
    // A Roth part with no basis entered counts $0 basis in both views.
    basisNotes: missingRothBasisNotes(
      analysis.map((a) => ({ ...a, name: a.displayName })),
    ),
    people: people.map((p) => ({
      id: p.id,
      name: p.name,
      birthYear: calendarYear(p.dateOfBirth),
    })),
  };
}

/** The latest snapshot's breakdown and each Retirement account's early access, read once. */
export async function loadTaxBuckets(db: DbOrTx, asOf: Date) {
  const [people, perfAccounts, snapshotData, rothBasisRows, contributionLinks] =
    await Promise.all([
      db.select().from(schema.people),
      listPerformanceAccounts(db),
      getLatestSnapshot(db),
      listAccountBasis(db),
      listJobAccountLinks(db),
    ]);

  const jobs = await listJobs(db);

  const breakdown = computeTaxBucketBreakdown(
    snapshotData,
    people.map((p) => ({ id: p.id, name: p.name })),
    perfAccounts.map((p) => ({
      id: p.id,
      isActive: p.isActive,
      accountType: p.accountType,
      costBasis: p.costBasis,
    })),
  );

  const analysis = computeTaxBucketAnalysis({
    breakdown,
    ...earlyAccessInputs({
      jobs,
      jobLinkRows: contributionLinks,
      accountBasisRows: rothBasisRows,
      perfAccounts,
    }),
    people: people.map((p) => ({
      id: p.id,
      name: p.name,
      birthYear: calendarYear(p.dateOfBirth),
    })),
    currentDate: asOf,
  });
  return { breakdown, analysis, people, snapshotData };
}
