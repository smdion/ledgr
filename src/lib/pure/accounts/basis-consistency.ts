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

/**
 * Brokerage-style accounts holding money with no cost basis (0 can't tell "not entered"
 * from a real zero, and the projection taxes every dollar drawn as a gain).
 */
export function findMissingCostBasis<
  T extends { category: string; balance: number; costBasis: number },
>(accounts: readonly T[]): T[] {
  return accounts.filter(
    (a) =>
      tracksCostBasis(a.category) && a.balance >= 1 && a.costBasis < HALF_CENT,
  );
}

/** The projection's note for one such account. */
export function missingCostBasisWarning(name: string): string {
  return `${name} has no cost basis entered, so the projection taxes everything drawn from it as capital gains. Enter what you paid in the Performance page's Basis columns (Brokerage page for Portfolio accounts).`;
}

/** The note for each owned Roth part (a type that carries a Roth basis) holding money with no
 *  basis entered: its basis counts as $0. One note per name. */
export function missingRothBasisNotes(
  parts: readonly {
    name: string;
    category: AccountCategory;
    taxType: PortfolioTaxType;
    balance: number;
    ownerPersonId?: number | null;
    rothBasisMeta?: unknown;
  }[],
): string[] {
  const missing = parts.filter(
    (p) =>
      isTaxFreeBucket(p.taxType) &&
      tracksRothBasis(p.category) &&
      p.ownerPersonId != null &&
      p.balance >= 1 &&
      p.rothBasisMeta == null,
  );
  return [...new Set(missing.map((p) => missingRothBasisNote(p.name)))];
}
