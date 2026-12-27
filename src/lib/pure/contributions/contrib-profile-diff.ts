/**
 * Diff shown before swapping the active Contribution Profile: what each account contributes
 * under a profile, its entry over its own settings, so a swap can change or drop it.
 */

import type { EmployerMatchType } from "@/lib/config/enum-values";
import {
  parseEmployerMatch,
  type EmployerMatch,
} from "@/lib/pure/contributions/contribution-amount";
import {
  mergedMatchRate,
  storedMatchRate,
} from "@/lib/pure/contributions/employer-match";
import { takesFromBonusCheck } from "@/lib/pure/paycheck/bonus";
import { formatUsd } from "@/lib/utils/currency";
import { toNumber } from "@/lib/utils/numbers";

type ContributionFieldSet = {
  contributionValue?: string | number | null;
  contributionMethod?: string | null;
  employerMatchType?: EmployerMatchType | null;
  employerMatchValue?: string | number | null;
  employerMatchRate?: string | number | null;
  employerMaxMatchPct?: string | number | null;
  autoMaximize?: boolean | null;
  isActive?: boolean | null;
  /** Also taken from bonus checks — absent means no. */
  fromBonus?: boolean | null;
  /** A Roth IRA account's route — absent means direct. */
  rothRoute?: string | null;
  /** Cosmetic only — deliberately excluded from the comparison below. */
  displayNameCustom?: string | null;
};

export type DiffAccount = {
  id: number;
  accountName: string;
  /** Paid through payroll — only then does `fromBonus` mean anything
   *  (takesFromBonusCheck). Absent = yes. */
  isPayroll?: boolean;
  live: ContributionFieldSet;
};

/** An account's settings under a profile: what its entry leaves out is the account's own. */
function underProfile(
  live: ContributionFieldSet,
  entry: ContributionFieldSet = {},
): ContributionFieldSet {
  return { ...live, ...entry, employerMatchRate: mergedMatchRate(live, entry) };
}

/** Excluded, or with no value set: its other settings then change nothing. */
function contributesNothing(fields: ContributionFieldSet): boolean {
  return fields.isActive === false || fields.contributionValue == null;
}

function matchTerms(fields: ContributionFieldSet): EmployerMatch {
  return parseEmployerMatch(
    fields.employerMatchType ?? null,
    toNumber(fields.employerMatchValue),
    toNumber(fields.employerMaxMatchPct),
    storedMatchRate(fields.employerMatchRate),
  );
}

/** What the account contributes, in one spelling: "8" and "8.00" are the same value, and an
 *  absent setting is its default. A custom display name isn't part of it. */
function contributionTerms(fields: ContributionFieldSet, isPayroll: boolean) {
  return {
    value: toNumber(fields.contributionValue),
    // No method reads as a percent, as the contribution figures read it.
    method: fields.contributionMethod ?? "percent_of_salary",
    match: matchTerms(fields),
    autoMaximize: fields.autoMaximize ?? false,
    rothRoute: fields.rothRoute ?? "direct",
    fromBonus: takesFromBonusCheck({
      isPayrollDeducted: isPayroll,
      fromBonus: fields.fromBonus ?? undefined,
    }),
  };
}

function sameContribution(
  a: ContributionFieldSet,
  b: ContributionFieldSet,
  isPayroll: boolean,
): boolean {
  if (contributesNothing(a) || contributesNothing(b))
    return contributesNothing(a) && contributesNothing(b);
  return (
    JSON.stringify(contributionTerms(a, isPayroll)) ===
    JSON.stringify(contributionTerms(b, isPayroll))
  );
}

function formatValue(fields: ContributionFieldSet, isPayroll: boolean): string {
  if (fields.isActive === false) return "excluded";
  if (fields.contributionValue == null) return "not set";
  const terms = contributionTerms(fields, isPayroll);
  // With its "$", so privacy mode finds and masks it in the line.
  const amount =
    terms.method === "percent_of_salary"
      ? `${terms.value}%`
      : formatUsd(terms.value);
  const route = terms.rothRoute === "backdoor" ? " via backdoor" : "";
  return `${amount}${route}${terms.fromBonus ? " + bonus checks" : ""}`;
}

/**
 * One line per account whose contribution changes when `outgoing` is swapped for
 * `incoming`; only accounts `outgoing` touches can produce one.
 */
export function diffContributionProfileSwap(
  outgoing: Record<string, ContributionFieldSet>,
  incoming: Record<string, ContributionFieldSet>,
  accounts: DiffAccount[],
): string[] {
  const lines: string[] = [];
  for (const account of accounts) {
    const key = String(account.id);
    const outgoingFields = outgoing[key];
    if (!outgoingFields || Object.keys(outgoingFields).length === 0) continue;

    const before = underProfile(account.live, outgoingFields);
    const after = underProfile(account.live, incoming[key]);
    const isPayroll = account.isPayroll !== false;
    if (sameContribution(before, after, isPayroll)) continue;

    const from = formatValue(before, isPayroll);
    const to = formatValue(after, isPayroll);
    lines.push(
      `${account.accountName}: ${from} → ${to}${
        from === to
          ? ", with a different method, match or auto-maximize setting"
          : ""
      }`,
    );
  }
  return lines;
}
