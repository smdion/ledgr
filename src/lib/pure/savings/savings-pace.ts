/**
 * Saved so far this year and the year-end heading, per tracked account and household, from each
 * account's money so far (money-so-far.ts).
 * Only today's paycheck setup is known, so only the latest contribution is judged against it.
 */
import { roundToCents } from "@/lib/utils/math";
import type {
  LatestContribution,
  LatestContributionVerdict,
} from "../investments/deposit-check";

export type PaceStatus =
  /** Saved the full year's plan already. */
  | "met"
  /** The latest contribution matches today's setup. */
  | "on_pace"
  /** The latest contribution differs from today's setup. */
  | "differs"
  /** The feed sent no contribution recently. */
  | "no_recent"
  /** No transactions to check (balance-only feed or none): estimated. */
  | "estimated"
  | "no_plan";

type PacePlan = {
  /** The year's plan at today's setup, employee + employer. */
  yearly: number;
  /** Of it, what's still to come after today. */
  remaining: number;
};

export type PaceAccountInput = {
  performanceAccountId: number;
  label: string;
  /** Contributions this year (employee + employer) in Performance, and seen by a feed since. */
  recorded: number;
  /** The plan since the day `recorded` is known through (money-so-far.ts). */
  estimated: number;
  /** The latest contribution vs today's setup; null when the feed sends no transactions. */
  latest: LatestContribution | null;
  /** The account's paycheck setup (null: none). */
  plan: PacePlan | null;
  /** A contribution pays into it this year, an ended job's included. */
  paidThisYear: boolean;
};

const FROM_LATEST: Record<LatestContributionVerdict, PaceStatus> = {
  matches: "on_pace",
  differs: "differs",
  none: "no_recent",
};

/** The target is met by recorded money alone: an estimate isn't saved yet. */
function status(a: PaceAccountInput): PaceStatus {
  const yearly = a.plan?.yearly ?? 0;
  if (yearly <= 0) return "no_plan";
  if (roundToCents(a.recorded) >= yearly) return "met";
  return a.latest === null ? "estimated" : FROM_LATEST[a.latest.verdict];
}

/** The household: on pace only when every checked account is. */
function totalStatus(statuses: readonly PaceStatus[]): PaceStatus {
  const planned = statuses.filter((s) => s !== "no_plan");
  if (planned.length === 0) return "no_plan";
  if (planned.every((s) => s === "met")) return "met";
  for (const s of ["differs", "no_recent"] as const)
    if (planned.includes(s)) return s;
  return planned.some((s) => s === "on_pace") ? "on_pace" : "estimated";
}

export function savingsPace(
  accounts: readonly PaceAccountInput[],
  /** What the contributions linked to no tracked account are estimated to have put in so far. */
  unlinked: number,
) {
  const rows = accounts
    .map((a) => {
      const saved = roundToCents(a.recorded + a.estimated);
      return {
        performanceAccountId: a.performanceAccountId,
        label: a.label,
        /** So far this year, its estimated part included. */
        saved,
        estimated: roundToCents(a.estimated),
        /** The full year at today's setup. */
        planYear: roundToCents(a.plan?.yearly ?? 0),
        /** Saved so far, and the rest of the year at today's setup. */
        yearEnd: roundToCents(saved + (a.plan?.remaining ?? 0)),
        status: status(a),
        /** What the status was judged on (the card's hover). */
        latest: a.latest,
        paidThisYear: a.paidThisYear,
      };
    })
    .filter((r) => r.planYear > 0 || r.saved !== 0)
    .sort((x, y) => y.planYear - x.planYear || y.saved - x.saved);
  // Totals cover the accounts a contribution pays into this year, as Contributions' do. Money in
  // any other account (an ESPP with no contribution set up) shows on its own row only.
  const counted = rows.filter((r) => r.paidThisYear);
  const sum = (k: "saved" | "estimated" | "planYear" | "yearEnd", more = 0) =>
    roundToCents(counted.reduce((t, r) => t + r[k], more));
  return {
    accounts: rows,
    total: {
      saved: sum("saved", unlinked),
      estimated: sum("estimated", unlinked),
      planYear: sum("planYear"),
      yearEnd: sum("yearEnd"),
      status: totalStatus(counted.map((r) => r.status)),
    },
  };
}
