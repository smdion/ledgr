/** Missing basis: accounts holding money with none entered, and what the page says of them. */
import { HALF_CENT } from "@/lib/constants";
import {
  isTaxFreeBucket,
  tracksCostBasis,
  tracksRothBasis,
  type AccountCategory,
} from "@/lib/config/account-types";
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import { missingRothBasisNote } from "@/lib/config/eligibility-labels";
import { sumBy } from "@/lib/utils/math";

/** An account's cost basis, null when none is entered. The column can't be null, so its 0
 *  can't tell "not entered" from a real zero, and reads as not entered. */
export function enteredCostBasis(
  stored: number | string | null | undefined,
): number | null {
  const basis = Number(stored);
  return basis >= HALF_CENT ? basis : null;
}

/** What was paid and the gain over it, for the accounts with a cost basis entered; null when none
 *  has one. An account with none is left out: its whole balance would read as gain. */
export function unrealizedGainOf(
  accounts: readonly {
    balance: number;
    costBasis: number | string | null | undefined;
  }[],
): { costBasis: number; unrealized: number } | null {
  const entered = accounts.flatMap(({ balance, costBasis }) => {
    const basis = enteredCostBasis(costBasis);
    return basis === null ? [] : [{ balance, basis }];
  });
  if (entered.length === 0) return null;
  const costBasis = sumBy(entered, (a) => a.basis);
  return {
    costBasis,
    unrealized: sumBy(entered, (a) => a.balance) - costBasis,
  };
}

/**
 * Brokerage-style accounts holding money with no cost basis: the projection taxes every
 * dollar drawn as a gain.
 */
export function findMissingCostBasis<
  T extends {
    category: string;
    balance: number;
    costBasis: number | string | null | undefined;
  },
>(accounts: readonly T[]): T[] {
  return accounts.filter(
    (a) =>
      tracksCostBasis(a.category) &&
      a.balance >= 1 &&
      enteredCostBasis(a.costBasis) === null,
  );
}

/** The projection's note for one such account. */
export function missingCostBasisWarning(name: string): string {
  return `${name} has no cost basis entered, so the projection taxes everything drawn from it as capital gains. Enter what you paid in the Performance page's Basis columns (Brokerage page for Portfolio accounts).`;
}

type RothPart = {
  category: AccountCategory;
  taxType: PortfolioTaxType;
  balance: number;
  ownerPersonId?: number | null;
  rothBasisMeta?: unknown;
};

/** An owned Roth part (a type that carries a Roth basis) holding money with no basis entered. */
export function isRothBasisMissing(part: RothPart): boolean {
  return (
    isTaxFreeBucket(part.taxType) &&
    tracksRothBasis(part.category) &&
    part.ownerPersonId != null &&
    part.balance >= 1 &&
    part.rothBasisMeta == null
  );
}

/** The note for each such part: its basis counts as $0. One note per name. */
export function missingRothBasisNotes(
  parts: readonly (RothPart & { name: string })[],
): string[] {
  const missing = parts.filter(isRothBasisMissing);
  return [...new Set(missing.map((p) => missingRothBasisNote(p.name)))];
}
