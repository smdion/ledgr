import { buildIndividualYearBalances } from "../individual-accounts/reconcile";
import { yearAccountView } from "../individual-accounts/year-view";
import { scopedBalances } from "../balance-utils";
import { computeNonRetirementExclusion } from "@/lib/pure/accounts/eligibility";
import type { yearGapDraw } from "../gap-year-draw";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** The year's per-account rows and its year-end balances. */
export function closeYearAccounts(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  year: {
    /** What the year put in each account, by account key. */
    accountFlows: {
      contributions: Map<string, number>;
      match: Map<string, number>;
      growth: Map<string, number>;
      intentional: Map<string, number>;
      ramp: Map<string, number>;
    };
    gapRun: ReturnType<typeof yearGapDraw>["gapRun"];
  },
) {
  const { indAccounts, indKey, indParentCat, holdsRealAccount } = ctx;
  const { indBalance, indBasis, brokBasis, balances } = state;
  const { accountFlows, gapRun } = year;
  // A gap year's draw maps (withdrawal, basis draws, Roth tax) and eligibility.
  const { eligibility, ...gapMaps } = gapRun.accounts ?? {
    eligibility: undefined,
  };
  const records = buildIndividualYearBalances(
    indAccounts,
    indKey,
    indBalance,
    indParentCat,
    "accumulation",
    {
      contribs: accountFlows.contributions,
      match: accountFlows.match,
      growth: accountFlows.growth,
      intentional: accountFlows.intentional,
      ramp: accountFlows.ramp,
      basis: indBasis,
      brokerageBasis: brokBasis,
      ...gapMaps,
    },
    eligibility,
  );

  const { allAccountsBalance, retirementBalance } = scopedBalances(
    balances,
    computeNonRetirementExclusion(indAccounts, indBalance, indKey),
  );

  const accountView = yearAccountView(indAccounts, records, holdsRealAccount);
  return { accountView, allAccountsBalance, retirementBalance };
}
