/**
 * A Roth conversion's per-account side: each category's share moves from its
 * Retirement-parented Traditional parts to their Roth parts, and its tax comes
 * from the Retirement brokerage's, the converting owners' first.
 */
import type { AccountCategory } from "../../../config/account-types";
import { isRetirementMoney } from "../../../config/account-types";
import type { IndividualAccountInput } from "../../accounts/account-balances.types";
import type { IndKeyFn } from "@/lib/pure/accounts/account-part";
import { roundToCents, sumBy } from "../../../utils/math";
import {
  followDraws,
  followDrawsOnCopies,
  type BrokerageBasis,
} from "../brokerage-basis";
import { ROTH_SPLIT_PARTS } from "../../../config/tax-treatment-buckets";
import { debitByBalance } from "./debit-by-balance";
import { debitByOwner, type OwnerWeights } from "./owner-parts";
import { rmdOwnerOf } from "../rmd-enforcement";
import {
  addConversionBasis,
  type RothBasisState,
} from "@/lib/pure/accounts/roth-basis-tracking";

/** The account parts a conversion moves money on, their balances, each brokerage part's basis,
 *  each Roth part's tracked basis, which a conversion enters as `year`'s layer (its own five-year
 *  clock), and whose the conversion is, its tax sale's `payers` (`traditionalByOwner`). */
export type ConversionParts = {
  accounts: readonly IndividualAccountInput[];
  balances: Map<string, number>;
  keyOf: IndKeyFn;
  basis: BrokerageBasis;
  rothBasis: Map<string, RothBasisState>;
  year: number;
  payers: OwnerWeights;
};

/** The parts a conversion's tax sale is read from. */
type SaleParts = Omit<ConversionParts, "rothBasis" | "year" | "payers">;

/** A category's Retirement-parented account parts. */
function retirementParts(
  parts: Pick<ConversionParts, "accounts">,
  category: AccountCategory,
): IndividualAccountInput[] {
  return parts.accounts.filter(
    (ia) => ia.category === category && isRetirementMoney(ia.parentCategory),
  );
}

/** Each owner's Retirement-parented Traditional money: a conversion takes each part's share by
 *  balance, so this weighs whose the conversion is. An ownerless part is `rmdOwnerOf`'s. */
export function traditionalByOwner(
  parts: Omit<SaleParts, "basis">,
  primaryPersonId: number | null,
): Map<number, number> {
  const byOwner = new Map<number, number>();
  for (const ia of parts.accounts) {
    const personId = rmdOwnerOf(ia, primaryPersonId);
    if (personId == null || ia.taxType !== ROTH_SPLIT_PARTS.traditional)
      continue;
    if (!isRetirementMoney(ia.parentCategory)) continue;
    const balance = Math.max(0, parts.balances.get(parts.keyOf(ia)) ?? 0);
    byOwner.set(personId, (byOwner.get(personId) ?? 0) + balance);
  }
  return byOwner;
}

/** Each `categoryShare` comes from its Retirement-parented Traditional parts
 *  by balance, and each part's converted money lands on the same account's
 *  Roth part and its basis, which the opening state declares (a missing one throws). */
export function debitConvertedParts(
  parts: ConversionParts,
  categoryShare: Map<AccountCategory, number>,
): void {
  const { balances, keyOf } = parts;
  for (const [category, amount] of categoryShare) {
    if (amount <= 0) continue;
    const traditional = retirementParts(parts, category).filter(
      (ia) => ia.taxType === ROTH_SPLIT_PARTS.traditional,
    );
    const before = traditional.map((ia) =>
      Math.max(0, balances.get(keyOf(ia)) ?? 0),
    );
    debitByBalance(parts, traditional, amount);
    traditional.forEach((ia, i) => {
      const moved = roundToCents(before[i]! - (balances.get(keyOf(ia)) ?? 0));
      if (moved <= 0) return;
      const roth = keyOf({ ...ia, taxType: ROTH_SPLIT_PARTS.roth });
      // A declared Roth part always has tracked basis: one lookup proves both.
      const basis = parts.rothBasis.get(roth);
      if (!basis)
        throw new Error(
          `Roth conversion: "${ia.name}" (${ia.category}) has no Roth part to receive it`,
        );
      balances.set(roth, roundToCents((balances.get(roth) ?? 0) + moved));
      parts.rothBasis.set(roth, addConversionBasis(basis, parts.year, moved));
    });
  }
}

/** The conversion's tax, from the overflow category's Retirement-parented
 *  accounts, each payer's share from their own parts first (`debitByOwner`),
 *  each part giving up basis at its own ratio (average cost, IRC 1012). */
export function payConversionTaxFromParts(
  parts: ConversionParts,
  category: AccountCategory,
  tax: number,
): void {
  const { accounts, keyOf, balances, basis } = parts;
  followDrawsOnCopies(accounts, keyOf, balances, basis, (b) =>
    debitByOwner(
      { balances: b, keyOf },
      retirementParts(parts, category),
      parts.payers,
      tax,
    ),
  ).land();
}

/** The gain of a sale of `sold` for the conversion's tax, taken as `payConversionTaxFromParts`
 *  takes it from the parts as they stand now. One sale: a part's loss nets against another's
 *  gain. A sale past what they hold counts the rest as gain; with none held, nothing sells. */
export function taxSaleGains(
  parts: SaleParts,
  category: AccountCategory,
  payers: OwnerWeights,
): (sold: number) => number {
  const target = retirementParts(parts, category);
  const keys = target.map((ia) => parts.keyOf(ia));
  const balanceOf = (k: string) => Math.max(0, parts.balances.get(k) ?? 0);
  const balances = new Map(keys.map((k) => [k, balanceOf(k)]));
  const basis = new Map(keys.map((k) => [k, parts.basis.get(k) ?? 0]));
  const held = roundToCents(sumBy([...balances.values()], (b) => b));
  const basisHeld = sumBy([...basis.values()], (b) => b);
  return (sold) => {
    if (sold <= 0 || held <= 0) return 0;
    const drawn = new Map(balances);
    const drawnBasis = new Map(basis);
    const ledger = { balances: drawn, keyOf: parts.keyOf };
    followDraws(target, parts.keyOf, drawn, drawnBasis, () =>
      debitByOwner(ledger, target, payers, Math.min(sold, held)),
    );
    const basisOut = basisHeld - sumBy([...drawnBasis.values()], (b) => b);
    return roundToCents(Math.max(0, sold - basisOut));
  };
}
