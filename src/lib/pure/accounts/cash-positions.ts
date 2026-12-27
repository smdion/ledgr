/**
 * Uninvested cash (holdings' cash plus money outside any position): the whole portfolio's
 * judged against the target mix's cash target, and each HSA's against a cash buffer.
 * Only accounts that report holdings are counted.
 */
import {
  isPreTaxType,
  isRothIncomeLimited,
  paysMedical,
} from "@/lib/config/account-types";
import type { CompositionBucket } from "@/lib/config/enum-values";
import { HDHP_MIN_DEDUCTIBLE_KEY } from "@/lib/config/tax-params";
import type { HsaCoverageType } from "@/lib/config/enum-values";
import { REBALANCE_BANDS } from "@/lib/config/milestones";
import { CASH_DRAG_MIN_EXCESS } from "@/lib/config/recommendations";
import {
  portfolioBuckets,
  type ValuedHolding,
} from "@/lib/pure/investments/fund-facts";
import { singleClass } from "@/lib/pure/investments/fund-findings";
import { outsideRebalanceBand } from "@/lib/pure/investments/rebalance-words";
import { safeDivide, sumBy } from "@/lib/utils/math";

export type CashAccountInput = {
  simplefinAccountId: number;
  label: string;
  accountType: string | null;
  taxType: string | null;
  ownerPersonId: number | null;
  holdings: readonly ValuedHolding[];
  uninvestedCash: number | null;
};

export type CashFinding = {
  simplefinAccountId: number;
  label: string;
  /** Dollars to invest. */
  excess: number;
  /** The account's value: its holdings and its uninvested cash. */
  value: number;
};

/** Dollars known to be in the given buckets, and the account's whole value, both incl.
 *  uninvested cash. A fund with no known mix counts in the value only. `idle` leaves out
 *  the cash inside a mixed fund, which the household can't invest on its own. */
function cashIn(a: CashAccountInput, buckets: ReadonlySet<CompositionBucket>) {
  const { buckets: dollars, total } = portfolioBuckets(a.holdings);
  const outside = a.uninvestedCash ?? 0;
  let inClass = outside;
  for (const b of buckets) inClass += dollars[b];
  const cashFunds = a.holdings.filter((h) => {
    const bucket = singleClass(h.facts);
    return bucket !== null && buckets.has(bucket);
  });
  const idle = outside + sumBy(cashFunds, (h) => h.value);
  return { inClass, idle, value: total + outside };
}

/** The cash the whole portfolio holds over its target, named in the accounts that hold it:
 *  the one with the most idle cash first, then the next for what is left. Cash kept for a
 *  purpose (an HSA's, a planned backdoor's) counts in the value but not as cash. */
export function judgeCashDrag(args: {
  accounts: readonly CashAccountInput[];
  /** The target mix's target for the class cash counts toward, and the
   *  buckets that class takes. null = the mix gives cash no target. */
  cashClass: {
    targetShare: number;
    buckets: readonly CompositionBucket[];
  } | null;
  /** While a backdoor Roth is the plan, money in a traditional IRA is in
   *  transit, not drag. */
  excludeTraditionalIra: boolean;
}): CashFinding[] {
  const cls = args.cashClass;
  if (!cls) return [];
  const buckets = new Set(cls.buckets);
  const positions = args.accounts.map((account) => ({
    account,
    ...cashIn(account, buckets),
  }));
  const judged = positions.filter(({ account: { accountType, taxType } }) => {
    if (accountType === null) return true;
    if (paysMedical(accountType)) return false;
    // A whole-account link has no tax type; while a backdoor is the plan,
    // treat an IRA of unknown type like a traditional one (its cash may be
    // the contribution waiting to convert).
    return !(
      args.excludeTraditionalIra &&
      isRothIncomeLimited(accountType) &&
      (taxType === null || isPreTaxType(taxType))
    );
  });
  const portfolio = sumBy(positions, (p) => p.value);
  const cash = sumBy(judged, (p) => p.inClass);
  const share = safeDivide(cash, portfolio, 0);
  const over = share - cls.targetShare;
  if (over < REBALANCE_BANDS.minMove) return [];
  if (!outsideRebalanceBand(share, cls.targetShare)) return [];

  let left = over * portfolio;
  const out: CashFinding[] = [];
  for (const { account, idle, value } of judged.sort(
    (x, y) => y.idle - x.idle,
  )) {
    const excess = Math.min(left, idle);
    if (excess < CASH_DRAG_MIN_EXCESS) break;
    out.push({
      simplefinAccountId: account.simplefinAccountId,
      label: account.label,
      excess,
      value,
    });
    left -= excess;
  }
  return out;
}

/** Each person's default HSA cash buffer: the year's HDHP minimum
 *  deductible for their coverage; null when coverage or the row is unknown. */
export function hsaCashBuffers(args: {
  people: readonly { personId: number; hsaCoverageType: string | null }[];
  limits: Record<string, number>;
}): { personId: number; buffer: number | null }[] {
  return args.people.map((p) => {
    const key =
      p.hsaCoverageType !== null
        ? HDHP_MIN_DEDUCTIBLE_KEY[p.hsaCoverageType as HsaCoverageType]
        : undefined;
    return {
      personId: p.personId,
      buffer: key !== undefined ? (args.limits[key] ?? null) : null,
    };
  });
}

/** The cash to keep in a person's HSA: the household setting, else their
 *  HDHP-deductible default; null = unknown (no item). The one rule — the
 *  HSA cash item and the buffer shown under the HSA both use it. */
export function resolveHsaCashBuffer(
  bufferSetting: number | null,
  defaultBuffers: readonly { personId: number; buffer: number | null }[],
  ownerPersonId: number | null,
): number | null {
  if (bufferSetting !== null) return bufferSetting;
  if (ownerPersonId === null) return null;
  return (
    defaultBuffers.find((b) => b.personId === ownerPersonId)?.buffer ?? null
  );
}

/** The target mix's cash class and its target for judgeCashDrag (the active Retirement
 *  Profile's glide path at today's age); null when the mix gives cash no target. */
export function currentCashClass(overview: {
  allocation: {
    categories: readonly {
      bucket: CompositionBucket;
      assetClassId: number | null;
    }[];
    rows: readonly {
      assetClassId: number;
      buckets: readonly CompositionBucket[];
      targetPct: number | null;
    }[];
  };
}): { targetShare: number; buckets: readonly CompositionBucket[] } | null {
  const classId =
    overview.allocation.categories.find((c) => c.bucket === "cash")
      ?.assetClassId ?? null;
  const row = overview.allocation.rows.find((r) => r.assetClassId === classId);
  return row && row.targetPct !== null
    ? { targetShare: row.targetPct, buckets: row.buckets }
    : null;
}

export function judgeHsaCash(args: {
  accounts: readonly CashAccountInput[];
  /** Household setting (dollars per HSA); null = the deductible default. */
  bufferSetting: number | null;
  defaultBuffers: readonly { personId: number; buffer: number | null }[];
}): (CashFinding & { buffer: number })[] {
  const cash = new Set<CompositionBucket>(["cash"]);
  const out: (CashFinding & { buffer: number })[] = [];
  for (const a of args.accounts) {
    if (a.accountType === null || !paysMedical(a.accountType)) continue;
    const buffer = resolveHsaCashBuffer(
      args.bufferSetting,
      args.defaultBuffers,
      a.ownerPersonId,
    );
    if (buffer === null) continue;
    const { inClass, value } = cashIn(a, cash);
    const excess = inClass - buffer;
    // Same minimum move as rebalancing, relative to the account.
    if (value <= 0 || excess < REBALANCE_BANDS.minMove * value) continue;
    out.push({
      simplefinAccountId: a.simplefinAccountId,
      label: a.label,
      excess,
      value,
      buffer,
    });
  }
  return out;
}
