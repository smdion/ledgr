/**
 * Shared label resolution for a portfolio snapshot account row, so every
 * reader labels a jointly-tracked account's per-owner rows the same way
 * (RULES.md § How Ledgr calculates 1).
 */
import { accountDisplayName } from "@/lib/utils/account-name";
import { ownerFromParts } from "@/lib/utils/part-owners";

type PortfolioLabelAccount = {
  accountType: string;
  subType: string | null;
  label: string | null;
  institution: string;
};

type PortfolioLabelPerf =
  | {
      label: string | null;
      displayName: string | null;
      accountLabel: string | null;
      ownershipType: string | null;
      /** A part with no owner of its own is this person's (partOwnerIds). */
      ownerPersonId?: number | null;
      /** The account's owner from its parts, when the caller read it (withPartsOwner). */
      partsOwner?: string | null;
    }
  | undefined;

/**
 * A snapshot part's or contribution row's display label. A row with its own person names
 * that person, even under a joint account. A row with none names the account's owner from
 * its parts when the caller gives it, else its own owner as one part (ownerFromParts).
 */
export function portfolioAccountLabel(
  account: PortfolioLabelAccount,
  perf: PortfolioLabelPerf,
  ownerPersonId: number | null,
  peopleMap: Map<number, string>,
): string {
  const partsOwner =
    ownerPersonId == null && perf?.partsOwner !== undefined
      ? perf.partsOwner
      : ownerFromParts([{ ownerPersonId }], peopleMap, perf ?? {});
  return accountDisplayName({
    accountType: account.accountType,
    subType: account.subType,
    label: account.label,
    trackedLabel: perf?.label,
    institution: account.institution,
    displayName: perf?.displayName ?? null,
    accountLabel: perf?.accountLabel ?? null,
    ownershipType:
      ownerPersonId != null ? "individual" : (perf?.ownershipType ?? null),
    partsOwner,
  });
}
