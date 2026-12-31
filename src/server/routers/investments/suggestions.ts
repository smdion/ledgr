/**
 * Suggested Performance and Roth-basis figures from SimpleFIN transactions.
 * Read-only: forms prefill from these and save through the usual mutations, which record
 * what was counted (server/services/sync/fill-ledger.ts).
 */
import { z } from "zod/v4";
import { zYear } from "@/lib/utils/zod-fields";
import { eq } from "drizzle-orm";
import {
  adminProcedure,
  createTRPCRouter,
  protectedProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import {
  getEmployerMatchSubType,
  isTaxFreeBucket,
} from "@/lib/config/account-types";
import { getTransactionCoverageStart } from "@/server/services/sync/simplefin/coverage";
import { addDays } from "@/lib/utils/date";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { mixFor } from "@/lib/pure/investments/flow-suggestions";
import { plannedSince } from "@/lib/pure/investments/planned-since";
import {
  accountTotal,
  NOTHING,
} from "@/lib/pure/contributions/account-money-shares";
import { sumBy } from "@/lib/utils/math";
import {
  reportedDay,
  rowsPerAccount,
  snapshotNewMoney,
  suggestBasisRow,
} from "@/lib/pure/investments/fill-suggestions";
import {
  RECENT_ACTIVITY_DAYS,
  sentTransactions,
} from "@/lib/pure/sync/simplefin-feeds";
import { suggestSnapshotAmounts } from "@/lib/pure/net-worth/snapshot-suggestions";
import { loadContributionMix } from "@/server/services/contributions/contribution-mix";
import { listClosedYears } from "@/server/data/performance-rows";
import { loadFillRecord } from "@/server/services/sync/fill-ledger";
import { toNumber } from "@/lib/utils/numbers";
import { readStoredRothBasis } from "@/lib/pure/accounts/stored-roth-basis";
import {
  loadAccounts,
  loadClassifiedTransactions,
  loadFeedContext,
} from "@/server/data/investments";
import { savingsPace } from "@/lib/pure/savings/savings-pace";
import {
  loadLiveContributions,
  toPaceInput,
} from "@/server/services/investments/live-contributions";
import {
  loadPerformanceSuggestions,
  loadPlansOn,
  loadYearRows,
} from "@/server/services/investments/fill-suggestions";

export const investmentSuggestionsRouter = createTRPCRouter({
  /**
   * Suggested balances for a new portfolio snapshot, by snapshot
   * sub-account key, from linked SimpleFIN accounts.
   */
  listSnapshotSuggestions: adminProcedure.query(async ({ ctx }) => {
    const [context, accounts, mix, perfAccounts] = await Promise.all([
      loadFeedContext(ctx.db),
      loadAccounts(ctx.db, ctx.scope),
      loadContributionMix(ctx.db, ctx.scope.asOf),
      ctx.db
        .select({
          id: schema.performanceAccounts.id,
          accountType: schema.performanceAccounts.accountType,
        })
        .from(schema.performanceAccounts),
    ]);
    const { feeds, subs, snapshotDate, lastTransactionDay } = context;
    const today = ctx.scope.today;
    const recentSince = addDays(today, -RECENT_ACTIVITY_DAYS);
    // Placing contributions uses this year's paycheck setup at a flat rate,
    // which isn't fair across a year end or a long gap; then the change is
    // just divided by size.
    const snapshotTooOld =
      snapshotDate !== null &&
      (snapshotDate.slice(0, 4) !== today.slice(0, 4) ||
        snapshotDate < recentSince);
    const contributions = snapshotDate
      ? (
          await loadClassifiedTransactions(ctx.db, ctx.scope, {
            since: snapshotDate,
          })
        ).filter(
          (r) =>
            r.posted > snapshotDate &&
            !r.pending &&
            !r.voided &&
            r.kind === "contribution",
        )
      : [];
    const typeOf = new Map(perfAccounts.map((p) => [p.id, p.accountType]));
    // A feed's balance is from its own day, so the plan is read on each of them.
    const wholeFeeds = (accountId: number) =>
      feeds.filter((f) => f.performanceAccountId === accountId && !f.subKey);
    const reported = (accountId: number) =>
      reportedDay(wholeFeeds(accountId), today);
    const plansOn =
      snapshotDate !== null && !snapshotTooOld
        ? await loadPlansOn(
            ctx.db,
            [snapshotDate, ...perfAccounts.map((p) => reported(p.id))],
            ctx.scope.asOf.getFullYear(),
            ctx.scope,
          )
        : null;

    const {
      amounts,
      accounts: notes,
      unplaced,
    } = suggestSnapshotAmounts(
      subs,
      feeds.map((f) => ({ ...f, balanceDate: f.balanceDay })),
      (performanceAccountId) => {
        // A feed that now sends only a balance counts as balance-only here,
        // even if it sent transactions before.
        const whole = wholeFeeds(performanceAccountId);
        const partsOn = (day: string) =>
          plansOn?.(day).filter(
            (p) => p.performanceAccountId === performanceAccountId,
          ) ?? [];
        return snapshotNewMoney({
          mix: mix.get(performanceAccountId),
          snapshotDate,
          snapshotTooOld,
          feeds: whole,
          sendsTransactions: sentTransactions(
            whole.map((f) => f.id),
            lastTransactionDay,
            recentSince,
          ),
          contributions,
          plannedThrough: (day) =>
            snapshotDate === null
              ? NOTHING
              : plannedSince(
                  partsOn(snapshotDate),
                  partsOn(day),
                  snapshotDate,
                  day,
                ),
          today,
        });
      },
      (performanceAccountId) => {
        const type = typeOf.get(performanceAccountId);
        return type ? getEmployerMatchSubType(type) : null;
      },
    );
    return {
      snapshotDate,
      snapshotTooOld,
      amounts: [...amounts].map(([key, amount]) => ({ key, amount })),
      accounts: [...notes].map(([performanceAccountId, note]) => ({
        performanceAccountId,
        ...note,
      })),
      /** Feeds whose money no part of the latest snapshot holds, by the institution's name. */
      unplaced: unplaced.map((u) => ({
        ...u,
        name: accounts.get(u.feedId)?.feedName ?? "",
      })),
    };
  }),

  /**
   * The year's Performance rows with what SimpleFIN has seen that no saved
   * fill has counted yet, added onto the stored figures.
   */
  listPerformanceSuggestions: adminProcedure
    .input(z.object({ year: zYear }))
    .query(async ({ ctx, input }) => ({
      year: input.year,
      accounts: await loadPerformanceSuggestions(
        ctx.db,
        input.year,
        ctx.scope.asOf,
        ctx.scope,
      ),
    })),

  /**
   * Saved so far this year against the paycheck plan, per tracked account
   * and for the household (Dashboard).
   */
  computeSavingsThisYear: protectedProcedure.query(async ({ ctx }) => {
    const { db, scope } = ctx;
    const live = await loadLiveContributions(db, scope.asOf, scope);
    return savingsPace(
      live.accounts.map(toPaceInput),
      sumBy([...live.unlinked.values()], accountTotal),
    );
  }),

  /**
   * The year's Roth basis rows plus Roth contributions and conversions no saved fill
   * counted yet (added onto the cumulative basis); money out reduces contributions first.
   */
  listBasisSuggestions: adminProcedure
    .input(z.object({ year: zYear }))
    .query(async ({ ctx, input }) => {
      const closed = (await listClosedYears(ctx.db)).has(input.year);
      const [ofYear, coverage, context, mix, ledger, flows, priorRows] =
        await Promise.all([
          ctx.db
            .select()
            .from(schema.accountBasis)
            .where(eq(schema.accountBasis.year, input.year)),
          getTransactionCoverageStart(ctx.db),
          ctx.scope.load(loadFeedContext),
          loadContributionMix(ctx.db, ctx.scope.asOf),
          loadFillRecord(ctx.db, "basis", input.year),
          loadYearRows(ctx.db, input.year, ctx.scope),
          ctx.db
            .select()
            .from(schema.accountBasis)
            .where(eq(schema.accountBasis.year, input.year - 1)),
        ]);
      // A closed year takes no fill.
      const basisRows = closed ? [] : ofYear;
      const perAccount = rowsPerAccount(basisRows);
      const figures = (row: typeof schema.accountBasis.$inferSelect) =>
        readStoredRothBasis({
          contributionBasis: toNumber(row.contributionBasis),
          conversionBasis: toNumber(row.conversionBasis),
        });
      const accounts = basisRows.map((r) => {
        const prior = priorRows.find(
          (p) =>
            p.performanceAccountId === r.performanceAccountId &&
            p.ownerPersonId === r.ownerPersonId,
        );
        const { belowZero, ...own } = figures(r);
        const suggestion = suggestBasisRow(
          {
            id: r.id,
            performanceAccountId: r.performanceAccountId,
            ownerPersonId: r.ownerPersonId,
            ...own,
            isSeeded: r.isSeeded,
            updatedDay: calendarDateOf(r.updatedAt),
            prior: prior ? figures(prior) : null,
          },
          {
            year: input.year,
            rowsOnAccount: perAccount.get(r.performanceAccountId) ?? 1,
            feeds: context.feeds,
            subs: context.subs,
            accountMix: mixFor(mix, r.performanceAccountId, r.ownerPersonId),
            ledger,
            flows,
            coverageStart: coverage ? calendarDateOf(coverage) : null,
            isRothTaxType: isTaxFreeBucket,
          },
        );
        // The stored figures below zero the suggestion builds on as 0.
        return { ...suggestion, ...(belowZero ? { belowZero } : {}) };
      });
      return { year: input.year, accounts };
    }),
});
