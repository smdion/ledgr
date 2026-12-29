/** Money that lands on a tax part of a spec's own account, whichever part the
 *  spec itself pays: a slot's money of a tax type no spec in its category
 *  carries, and the employer match, which is pre-tax beside a Roth spec too. */
import type { ContributionSpec } from "../types/contribution-spec";
import type { IndividualAccountInput } from "../../accounts/account-balances.types";
import { safeDivide, sumBy } from "../../../utils/math";
import type { PortfolioTaxType } from "../../../config/enum-values";
import type { IndKeyFn } from "@/lib/pure/accounts/account-part";
import { specKeyOf } from "./ledger";
import { creditWhole, partShares } from "./part-weights";
import type { SpecParts } from "./spec-accounts";

/**
 * Credits `amount` to each spec account's part of `taxType` (the opening state
 * declares it), weighted by the specs' own money (`moneyBySpec`, by spec key),
 * in the balances and in `credited`.
 */
export function creditAccountsPart(
  ledger: Record<"indAccounts", IndividualAccountInput[]> &
    Record<"indKey", IndKeyFn> &
    Record<"indBalance", Map<string, number>>,
  specAccount: Map<string, SpecParts>,
  specs: readonly ContributionSpec[],
  moneyBySpec: ReadonlyMap<string, number>,
  taxType: PortfolioTaxType,
  amount: number,
  credited: Map<string, number>,
): void {
  if (amount <= 0) return;
  const { indAccounts: accounts, indKey: keyOf, indBalance: balances } = ledger;
  const weights = new Map<string, number>();
  for (const sp of specs) {
    const sk = specKeyOf(sp);
    // Each of the spec's parts, by its share of the spec's money.
    const held = (specAccount.get(sk) ?? []).flatMap((key) =>
      accounts.filter((ia) => keyOf(ia) === key),
    );
    const shares = partShares(ledger, held);
    held.forEach((ia, i) => {
      const part = keyOf({ ...ia, taxType });
      const raw = (moneyBySpec.get(sk) ?? 0) * shares[i]!;
      weights.set(part, (weights.get(part) ?? 0) + raw);
    });
  }
  const total = sumBy([...weights.values()], (w) => w);
  const raw = [...weights.values()].map(
    (w) => amount * safeDivide(w, total, 1 / weights.size),
  );
  creditWhole([...weights.keys()], amount, raw, [credited, balances]);
}
