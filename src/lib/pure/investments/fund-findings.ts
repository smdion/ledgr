/**
 * Per-fund findings for the recommendations: tax-loss harvesting (taxable
 * positions well below reported average cost) and cheaper equivalents (single-class
 * IRA/taxable funds well above the low-cost line; saving measured to that line).
 */
import {
  hasOpenFundChoice,
  isTaxableCategory,
} from "@/lib/config/account-types";
import {
  COMPOSITION_BUCKET_VALUES,
  type CompositionBucket,
} from "@/lib/config/enum-values";
import { BUCKET_INDEX_PROXIES } from "@/lib/config/benchmarks";
import { LOW_COST_EXPENSE_RATIO } from "@/lib/config/milestones";
import { CHEAPER_FUND, TAX_LOSS_HARVEST } from "@/lib/config/recommendations";
import {
  wholeFundShare,
  type EffectiveFacts,
} from "@/lib/pure/investments/fund-facts";

export type FundAccountInput = {
  simplefinAccountId: number;
  label: string;
  accountType: string | null;
  holdings: readonly {
    securityId: number;
    name: string;
    symbol: string | null;
    shares: number | null;
    value: number;
    avgCostPerShare: number | null;
    facts: EffectiveFacts;
  }[];
};

export type HarvestFinding = {
  simplefinAccountId: number;
  accountLabel: string;
  fund: string;
  /** Unrealized loss (positive dollars). */
  loss: number;
};

/** What a position cost; null when the feed gives no average cost or no share count. */
function costOf(h: FundAccountInput["holdings"][number]): number | null {
  return h.avgCostPerShare === null || h.shares === null || h.shares <= 0
    ? null
    : h.avgCostPerShare * h.shares;
}

export function judgeTaxLossHarvest(
  accounts: readonly FundAccountInput[],
): HarvestFinding[] {
  const out: HarvestFinding[] = [];
  for (const a of accounts) {
    if (!isTaxableCategory(a.accountType)) continue;
    for (const h of a.holdings) {
      const cost = costOf(h);
      if (cost === null) continue;
      const loss = cost - h.value;
      if (cost <= 0 || loss < TAX_LOSS_HARVEST.minLossShare * cost) continue;
      out.push({
        simplefinAccountId: a.simplefinAccountId,
        accountLabel: a.label,
        fund: h.symbol ?? h.name,
        loss,
      });
    }
  }
  return out;
}

export type CheaperFundFinding = {
  simplefinAccountId: number;
  accountLabel: string;
  securityId: number;
  fund: string;
  expenseRatio: number;
  proxyLabel: string;
  /** Yearly fees above the low-cost line on today's value. */
  yearlySaving: number;
  /** What a sale costs in tax: none outside a taxable account; in one, the gain it
   *  realizes (value less cost; negative at a loss), null when the cost is unknown. */
  sale: { taxable: false } | { taxable: true; gain: number | null };
};

/** The bucket known to hold (nearly) all of a fund, or null for a mixed or
 *  mostly unknown one. */
export function singleClass(facts: EffectiveFacts): CompositionBucket | null {
  const c = facts.composition;
  if (!c) return null;
  for (const b of COMPOSITION_BUCKET_VALUES)
    if (wholeFundShare(c, b) >= CHEAPER_FUND.singleClassMinShare) return b;
  return null;
}

/** An account whose funds the household chooses freely (an IRA, a taxable
 *  account) — workplace-plan and HSA menus are fixed. */
export function canSwitchFunds(accountType: string | null): boolean {
  return accountType !== null && hasOpenFundChoice(accountType);
}

export function judgeCheaperFunds(
  accounts: readonly FundAccountInput[],
): CheaperFundFinding[] {
  const out: CheaperFundFinding[] = [];
  for (const a of accounts) {
    if (!canSwitchFunds(a.accountType)) continue;
    for (const h of a.holdings) {
      const cost = costOf(h);
      const er = h.facts.expenseRatio?.value ?? null;
      if (er === null) continue;
      const gap = er - LOW_COST_EXPENSE_RATIO;
      if (gap < CHEAPER_FUND.minExpenseGap) continue;
      const bucket = singleClass(h.facts);
      const proxy = bucket ? BUCKET_INDEX_PROXIES[bucket] : null;
      if (!proxy) continue;
      out.push({
        simplefinAccountId: a.simplefinAccountId,
        accountLabel: a.label,
        securityId: h.securityId,
        fund: h.symbol ?? h.name,
        expenseRatio: er,
        proxyLabel: proxy.label,
        yearlySaving: h.value * gap,
        sale: isTaxableCategory(a.accountType)
          ? {
              taxable: true,
              gain: cost === null ? null : h.value - cost,
            }
          : { taxable: false },
      });
    }
  }
  return out;
}
