/**
 * Holdings valued today and the Benchmarks overview built on them. Loaders
 * for the investments routers (Benchmarks, Portfolio account insights).
 */
import { sumBy } from "@/lib/utils/math";
import { accountFeesForYears } from "@/lib/pure/investments/account-fees";
import { untypedYears } from "@/lib/pure/investments/year-records";
import { eq, inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import {
  COMPOSITION_BUCKET_VALUES,
  MAJOR_COMPOSITION_BUCKETS,
  type CompositionBucket,
} from "@/lib/config/enum-values";
import {
  accountRollup,
  blendedCost,
  effectiveFacts,
  portfolioBuckets,
  valueByClass,
} from "@/lib/pure/investments/fund-facts";
import { assetMixReadingOf } from "@/lib/pure/investments/asset-mix-reading";
import {
  buildCorrelationMatrix,
  interpolateAllocations,
  portfolioMedianRate,
} from "@/lib/pure/simulation/random";
import {
  clampInflationRate,
  withInflation,
} from "@/lib/pure/simulation/inflation-rate";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { MixSource } from "@/lib/config/published-mix";
import {
  LAST_MIX_AGE,
  publishedStockShare,
} from "@/lib/pure/simulation/published-mix";
import { publishedMixes } from "@/server/services/simulation/built-in-mix";
import { ageOnDate } from "@/lib/pure/household/age";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { readLatestMarketCloses } from "@/server/services/investments/market-prices";
import { getSecContact } from "@/lib/sec/connection";
import { toFactRows } from "@/server/data/fund-facts";
import {
  loadAccounts,
  loadEnteredPeriods,
  loadLatestHoldings,
} from "@/server/data/investments";
import { periodOn } from "@/lib/pure/investments/holding-periods";
import { listCorrelationPairs } from "@/server/data/asset-class-correlations";
import { loadMarkedPrimaryPerson } from "@/server/data/people";
import { loadActiveMix } from "@/server/services/simulation/active-growth-model";
import type { Db } from "@/lib/db";
import type { Reads } from "@/server/data/request-scope";

/**
 * Which active asset class each composition bucket counts toward. A link to
 * an inactive class doesn't count (the bucket shows as left out).
 */
async function loadBucketLinks(
  db: Db,
): Promise<Map<CompositionBucket, number>> {
  const l = schema.assetClassBuckets;
  const a = schema.assetClassParams;
  const rows = await db
    .select({ bucket: l.bucket, assetClassId: l.assetClassId })
    .from(l)
    .innerJoin(a, eq(a.id, l.assetClassId))
    .where(eq(a.isActive, true));
  return new Map(rows.map((r) => [r.bucket, r.assetClassId]));
}

/** The share of stocks Vanguard's standard target-date funds hold at each age (0 on), for the plan's
 *  retirement age, to draw beside the glide path. Null with no plan, or when the mix is published
 *  Balanced (Money Guy's too), which is that line. */
function vanguardStockLine(
  shown: { growthChoice: GlidePathKey | null; source: MixSource | null },
  retirementAge: number | null,
): number[] | null {
  if (shown.growthChoice === null) return null;
  const { mixFrom } = GLIDE_PATH_PICKS[shown.growthChoice];
  const isThatLine = mixFrom === "default" && shown.source !== null;
  if (retirementAge === null || isThatLine) return null;
  return Array.from({ length: LAST_MIX_AGE + 1 }, (_, age) =>
    publishedStockShare(publishedMixes(), "default", retirementAge, age),
  );
}

/**
 * Target allocation by asset class for the primary person's age: the active Retirement
 * Profile's glide path (the engine's own interpolation). A mix that can't be used gives no
 * target; `glidePath.mixIssue` says why.
 */
async function targetByAssetClass(
  db: Db,
  asOf: Date,
  reads: Reads,
  activeClasses: Parameters<typeof loadActiveMix>[3],
) {
  const [person, model] = await Promise.all([
    loadMarkedPrimaryPerson(reads),
    loadActiveMix(db, asOf, reads, activeClasses),
  ]);
  const { retirementAge } = model;
  const pick = {
    key: model.growthChoice,
    label: model.label,
    mixIssue: model.mixIssue,
    source: model.source,
    profile: model.profile,
  };
  const usable = model.mixIssue === "none" ? model.mix : [];
  const age = person ? ageOnDate(person.dateOfBirth, asOf) : null;
  return {
    target: age === null ? {} : interpolateAllocations(usable, age),
    inflationRate: model.inflationRate,
    assetClasses: model.assetClasses,
    pick,
    chart: {
      age,
      /** The glide path the target comes from; empty when it can't be used. */
      glidePath: usable,
      /** The plan's retirement age under the active profile; null with no plan. */
      retirementAge,
      vanguardStocks: vanguardStockLine(model, retirementAge),
    },
  };
}

type ReportedHolding = Awaited<ReturnType<typeof loadLatestHoldings>>[number];

/** A fund held: as the feed reports it, or from Holding History, which has no share count. */
type HeldFund = Omit<ReportedHolding, "shares"> & { shares: number | null };

/**
 * The funds of linked feeds that send a balance and no holdings: each feed's latest balance,
 * split by the Holding History entry in force today for its account or part. A feed with no
 * entry is in `withoutHoldings`: its money is known, its mix isn't.
 */
async function enteredHoldings(
  db: Db,
  accounts: Awaited<ReturnType<typeof loadAccounts>>,
  reported: readonly ReportedHolding[],
  today: string,
) {
  const reporting = new Set(reported.map((h) => h.simplefinAccountId));
  const silent = [...accounts.values()].flatMap((a) =>
    a.performanceAccountId !== null &&
    a.balance !== null &&
    a.balance > 0 &&
    a.balanceDay !== null &&
    !reporting.has(a.id)
      ? [
          {
            id: a.id,
            performanceAccountId: a.performanceAccountId,
            subKey: a.subKey,
            label: a.label,
            balance: a.balance,
            balanceDay: a.balanceDay,
          },
        ]
      : [],
  );
  if (silent.length === 0) return { entered: [], withoutHoldings: [] };
  const periods = await loadEnteredPeriods(db);
  const split = silent.map((a) => ({
    ...a,
    weights:
      periodOn(periods, a.performanceAccountId, a.subKey, today)?.weights ??
      null,
  }));
  const funds = split.flatMap((a) =>
    Object.entries(a.weights ?? {}).map(([id, weight]) => ({
      simplefinAccountId: a.id,
      securityId: Number(id),
      asOf: a.balanceDay,
      value: a.balance * weight,
    })),
  );
  const s = schema.securities;
  const securities = funds.length
    ? await db
        .select({
          id: s.id,
          ticker: s.ticker,
          sourceSymbol: s.sourceSymbol,
          name: s.name,
          kind: s.kind,
        })
        .from(s)
        .where(inArray(s.id, [...new Set(funds.map((f) => f.securityId))]))
    : [];
  const entered = funds.flatMap(({ value, ...f }): HeldFund[] =>
    securities
      .filter((security) => security.id === f.securityId)
      .map(({ id: _, ...security }) => ({
        ...f,
        ...security,
        balanceDate: null,
        shares: null,
        reportedMarketValue: value,
        avgCostPerShare: null,
      })),
  );
  return {
    entered,
    withoutHoldings: split
      .filter((a) => a.weights === null)
      .map((a) => ({
        simplefinAccountId: a.id,
        label: a.label,
        total: a.balance,
      }))
      .sort((x, y) => y.total - x.total),
  };
}

/**
 * Holdings valued today with each fund's facts: shares × latest close when the ticker is
 * priced, else the institution's reported value; a Holding History fund (no share count) at its
 * part of the balance. A holding with neither is `unvalued`: its value is absent, never $0.
 */
export async function valueHoldings<H extends HeldFund>(
  db: Db,
  holdings: readonly H[],
  asOf: Date,
) {
  const securityIds = [...new Set(holdings.map((h) => h.securityId))];
  const [securities, facts] = securityIds.length
    ? await Promise.all([
        db
          .select()
          .from(schema.securities)
          .where(inArray(schema.securities.id, securityIds)),
        db
          .select()
          .from(schema.securityFacts)
          .where(inArray(schema.securityFacts.securityId, securityIds)),
      ])
    : [[], []];
  const today = calendarDateOf(asOf);
  const securityById = new Map(securities.map((s) => [s.id, s]));
  const factsBySecurity = new Map(
    securityIds.map((id) => [
      id,
      effectiveFacts(
        toFactRows(facts.filter((f) => f.securityId === id)),
        today,
      ),
    ]),
  );
  const closes = await readLatestMarketCloses(db, [
    ...new Set(holdings.map((h) => h.ticker).filter((t): t is string => !!t)),
  ]);

  const unvalued: H[] = [];
  const valued = holdings.flatMap((h) => {
    const { shares } = h;
    const close =
      h.ticker && shares !== null ? (closes.get(h.ticker) ?? null) : null;
    const security = securityById.get(h.securityId);
    const value =
      close && shares !== null ? shares * close.close : h.reportedMarketValue;
    if (value === null) {
      unvalued.push(h);
      return [];
    }
    return {
      ...h,
      value,
      valueBasis: close
        ? ("priced" as const)
        : shares === null
          ? ("entered" as const)
          : ("reported" as const),
      valuedOn: close ? close.date : h.asOf,
      facts: factsBySecurity.get(h.securityId)!,
      factsBasis: security?.factsBasis ?? null,
      factsSeriesName: security?.factsSeriesName ?? null,
      standInPending:
        security?.factsBasis === "standin" && !security.standinConfirmedAt,
      /** What the suggested stand-in's filings say (null until checked). */
      standInPreview:
        security?.factsBasis === "standin" && !security.standinConfirmedAt
          ? (security.standinPreview ?? null)
          : null,
    };
  });
  return { valued, unvalued };
}

/**
 * Cash not in any reported position (HSA cash, brokerage settlement): feed balance less the
 * positions as the institution valued them, only when both are same-day. null = can't tell,
 * as when one of its holdings has no value, or its funds come from Holding History.
 */
function uninvestedCash(
  account: { balance: number | null; balanceDay: string | null } | undefined,
  rows: readonly {
    asOf: string;
    value: number;
    valueBasis: "priced" | "reported" | "entered";
    reportedMarketValue: number | null;
  }[],
  holdsUnvalued: boolean,
): number | null {
  if (!account || account.balance === null || rows.length === 0) return null;
  if (holdsUnvalued || rows.some((r) => r.valueBasis === "entered"))
    return null;
  if (rows.some((r) => r.asOf !== account.balanceDay)) return null;
  const reported = sumBy(rows, (r) => r.reportedMarketValue ?? r.value);
  return Math.max(0, account.balance - reported);
}

/** The mix's expected return including the active plan's inflation: its median compounding rate
 *  (portfolioMedianRate) on the classes the profile's Simulation draws from, each weighted by the
 *  money in it; what the compounded fund cost grows at. Null: no money, or no plan. */
async function mixMedianRate(
  db: Db,
  classes: Awaited<ReturnType<typeof loadActiveMix>>["assetClasses"],
  byClass: ReadonlyMap<number, number>,
  inflationRate: number | null,
) {
  const classTotal = sumBy([...byClass.values()], (v) => v);
  if (classTotal <= 0 || inflationRate === null) return null;
  const correlations = await listCorrelationPairs(db);
  const aboveInflation = portfolioMedianRate(
    classes,
    buildCorrelationMatrix(classes, correlations),
    Object.fromEntries(
      [...byClass.entries()].map(([id, v]) => [id, v / classTotal]),
    ),
  );
  return withInflation(aboveInflation, clampInflationRate(inflationRate));
}

/** Holdings valued today, with each fund's facts; allocation vs target; blended cost. */
export async function loadHoldingsOverview(db: Db, asOf: Date, reads: Reads) {
  const year = asOf.getFullYear();
  const [holdings, accounts, sec, assetClasses] = await Promise.all([
    loadLatestHoldings(db),
    loadAccounts(db, reads),
    getSecContact(db),
    db
      .select()
      .from(schema.assetClassParams)
      .where(eq(schema.assetClassParams.isActive, true))
      .orderBy(schema.assetClassParams.sortOrder),
  ]);
  const { entered, withoutHoldings } = await enteredHoldings(
    db,
    accounts,
    holdings,
    calendarDateOf(asOf),
  );
  const [{ valued: allValued, unvalued: allUnvalued }, links, target] =
    await Promise.all([
      valueHoldings<HeldFund>(db, [...holdings, ...entered], asOf),
      loadBucketLinks(db),
      targetByAssetClass(db, asOf, reads, assetClasses),
    ]);
  // Only SimpleFIN accounts linked to a Ledgr account count: an unlinked feed
  // would count the same money twice. Their dollars are reported so the page
  // can say what's left out.
  const isLinked = (simplefinAccountId: number) =>
    accounts.get(simplefinAccountId)?.performanceAccountId != null;
  const valued = allValued.filter((v) => isLinked(v.simplefinAccountId));
  const unvalued = allUnvalued.filter((h) => isLinked(h.simplefinAccountId));
  const unvaluedIn = new Set(unvalued.map((h) => h.simplefinAccountId));
  const unlinkedTotals = new Map<number, number>();
  for (const v of allValued)
    if (!isLinked(v.simplefinAccountId))
      unlinkedTotals.set(
        v.simplefinAccountId,
        (unlinkedTotals.get(v.simplefinAccountId) ?? 0) + v.value,
      );
  const { buckets, unknown, total } = portfolioBuckets(valued);
  const { byClass, unlinked } = valueByClass(buckets, links);
  const expectedReturn = await mixMedianRate(
    db,
    target.assetClasses,
    byClass,
    target.inflationRate,
  );
  const byAccount = new Map<number, typeof valued>();
  for (const v of valued)
    byAccount.set(v.simplefinAccountId, [
      ...(byAccount.get(v.simplefinAccountId) ?? []),
      v,
    ]);

  const records = await db
    .select()
    .from(schema.accountPerformance)
    .where(inArray(schema.accountPerformance.year, [year - 1, year]));
  const untyped = untypedYears(records);

  return {
    secConnected: sec !== null,
    ...target.chart,
    /** The active Retirement Profile's glide path the targets come from. */
    targetGlidePath: target.pick,
    /** SimpleFIN accounts with holdings that aren't linked to a Ledgr
     *  account — left out of everything below. */
    unlinkedAccounts: [...unlinkedTotals.entries()]
      .map(([id, total]) => ({
        simplefinAccountId: id,
        label: accounts.get(id)?.label ?? "",
        total,
      }))
      .filter((a) => a.total > 0)
      .sort((x, y) => y.total - x.total),
    /** Linked accounts whose feed sends a balance and no holdings, with no Holding History entry
     *  for today: left out of everything below. */
    withoutHoldings,
    /** Linked holdings with no price and no reported value: absent, left out of everything below. */
    unvalued: unvalued.flatMap((h) =>
      // A Holding History fund (no share count) always has its part of the balance.
      h.shares === null
        ? []
        : [
            {
              simplefinAccountId: h.simplefinAccountId,
              securityId: h.securityId,
              symbol: h.ticker ?? h.sourceSymbol,
              name: h.name,
              shares: h.shares,
              label: accounts.get(h.simplefinAccountId)?.label ?? "",
            },
          ],
    ),
    accounts: [...byAccount.entries()]
      .map(([id, rows]) => {
        const a = accounts.get(id);
        return {
          simplefinAccountId: id,
          performanceAccountId: a?.performanceAccountId ?? null,
          label: a?.label ?? "",
          accountType: a?.accountType ?? null,
          /** From a sub-account link; null for a whole-account link. */
          taxType: a?.taxType ?? null,
          ownerPersonId: a?.ownerPersonId ?? a?.accountOwnerPersonId ?? null,
          total: rows.reduce((s, r) => s + r.value, 0),
          uninvestedCash: uninvestedCash(a, rows, unvaluedIn.has(id)),
          /** Its funds added up (null when it holds no money). */
          rollup: accountRollup(rows),
          holdings: rows
            .sort((x, y) => y.value - x.value)
            .map((r) => ({
              securityId: r.securityId,
              // A code SEC didn't confirm (e.g. the institution's own number
              // for a plan-only fund) is shown but never linked to a quote.
              symbol: r.ticker ?? r.sourceSymbol,
              /** SEC confirmed it's a public ticker (safe to link). */
              symbolConfirmed: r.ticker !== null,
              name: r.name,
              /** Null for a fund from Holding History. */
              shares: r.shares,
              /** The institution's average cost per share (null when not reported). */
              avgCostPerShare: r.avgCostPerShare,
              value: r.value,
              valueBasis: r.valueBasis,
              valuedOn: r.valuedOn,
              facts: r.facts,
              factsBasis: r.factsBasis,
              factsSeriesName: r.factsSeriesName,
              standInPending: r.standInPending,
              standInPreview: r.standInPreview,
            })),
        };
      })
      .sort((x, y) => y.total - x.total),
    allocation: {
      total,
      unknown,
      rows: assetClasses.map((a) => ({
        assetClassId: a.id,
        name: a.name,
        /** The fund categories counted toward it. */
        buckets: COMPOSITION_BUCKET_VALUES.filter((b) => links.get(b) === a.id),
        value: byClass.get(a.id) ?? 0,
        targetPct: target.target[a.id] ?? null,
      })),
      unmapped: unlinked.map((b) => ({ bucket: b, value: buckets[b] })),
      /** Every major fund category, held or not, with the class it counts toward. */
      categories: MAJOR_COMPOSITION_BUCKETS.map((b) => ({
        bucket: b,
        value: buckets[b],
        assetClassId: links.get(b) ?? null,
      })),
    },
    cost: blendedCost(valued),
    /** The current mix's expected yearly return; null when no money's
     *  mix is known. */
    expectedReturn,
    /** Account fees (Performance's Fees column) — the other kind of cost,
     *  shown beside fund costs, never added into them. */
    accountFees: accountFeesForYears(
      records.filter((r) => !untyped.has(r.year)),
      year,
    ),
  };
}

/** The holdings overview with its asset mix reading. */
export async function loadHoldingsOverviewWithMix(
  db: Db,
  asOf: Date,
  reads: Reads,
) {
  const overview = await loadHoldingsOverview(db, asOf, reads);
  return { ...overview, mix: assetMixReadingOf(overview) };
}
