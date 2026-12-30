/** Help copy for entering Performance figures: what each field holds, tips by account type,
 *  and the reconciliation checks' wording. Kept here so the form, the table and the closing
 *  review say the same thing. */
import type {
  GainsBehind,
  PerfCheck,
} from "@/lib/pure/investments/performance-checks";
import type { PerfField } from "@/lib/pure/investments/performance-annotations";
import { getDisplayConfig } from "@/lib/config/account-types";
import { calendarYear } from "@/lib/utils/date";
import { formatCurrency, formatDate } from "@/lib/utils/format";

export const PERF_FIELD_HELP: Record<
  PerfField,
  { label: string; help: string }
> = {
  beginningBalance: {
    label: "Beginning",
    help: "Where the year started: last year's ending. An account added during the year starts at $0 if you opened it that year, or at its first balance if you had it before. If you know what one you had before held on January 1, enter that instead.",
  },
  employeeContrib: {
    label: "You added",
    help: "New money you put in: payroll deductions and deposits from your bank. Not money moved from another account you track (that's a transfer), and not a conversion from an IRA you don't track.",
  },
  employerContributions: {
    label: "Employer added",
    help: "Money from your employer: a match, profit sharing, HSA deposits, or an ESPP discount.",
  },
  distributions: {
    label: "Paid out to you",
    help: "Withdrawals, or dividends paid to your bank. Not dividends that stayed in the account — they're already in the balance. Refunded or reversed withdrawals reduce this.",
  },
  rollovers: {
    label: "Moved between accounts",
    help: "Money moved between accounts you track: + on the account it arrived in, − on the one it left. Enter both sides. Money from an account you don't track goes here too (one side only).",
  },
  fees: {
    label: "Fees & taxes withheld",
    help: "Fees charged to the account, and taxes taken out (e.g. foreign tax withheld on dividends). Statements sometimes list these as debits. Not your funds' expense ratios — those come out of the funds' prices and are already in the gain.",
  },
  endingBalance: {
    label: "Ending",
    help: "The statement's total value on the last day. If a buy was placed but hadn't settled, the total already nets the new shares against the cash owed — use the total, not the holdings line.",
  },
  yearlyGainLoss: {
    label: "Gain/loss",
    help: "Worked out from the balances and money in and out. Enter the provider's figure only on purpose: the row then shows both.",
  },
};

/** Beside "Employer added" while it is $0 on an account whose plan has a match: money typed only as
 *  a total counts as the household's own. */
export const EMPLOYER_PART_MISSING =
  "Your plan has a match for this account. If part of the total came from your employer, type it here and take it off You added.";

type TipRule = {
  /** Applies to these account types (category keys), or any when absent. */
  accountTypes?: readonly string[];
  /** Applies when employer money is a purchase discount (ESPP). */
  discountBasis?: boolean;
  tip: string;
};

const TIPS: readonly TipRule[] = [
  {
    discountBasis: true,
    tip: "Count each purchase at market value: what you paid ÷ (1 − your plan's discount). The difference is the employer part. Withholding refunded before a purchase never reached the account — leave it out here.",
  },
  {
    accountTypes: ["ira"],
    tip: "Contributions are new money only. A conversion from a Traditional IRA you don't track moves money; it isn't a new contribution. Money contributed last year and converted this year belongs to last year.",
  },
  {
    accountTypes: ["hsa"],
    tip: "Employer HSA deposits go under Employer added. A withdrawal that was refunded or reversed reduces Paid out to you.",
  },
  {
    accountTypes: ["401k", "403b"],
    tip: "Take the year's employee, employer and fee totals from the year-to-date columns of the latest statement. Quarterly admin fees often appear as debits.",
  },
  {
    accountTypes: ["brokerage"],
    discountBasis: false,
    tip: "Dividends that are reinvested or left as cash are part of the gain, not Paid out to you.",
  },
];

/** Situation tips for an account, from its type and plan features. */
export function performanceTips(
  accountType: string | null,
  subType: string | null,
): string[] {
  if (!accountType) return [];
  const discount =
    getDisplayConfig(accountType, subType).employerContribKind === "discount";
  return TIPS.filter(
    (t) =>
      (!t.accountTypes || t.accountTypes.includes(accountType)) &&
      (t.discountBasis === undefined || t.discountBasis === discount),
  ).map((t) => t.tip);
}

const money = (n: number) => formatCurrency(Math.abs(n));

/** A check in plain words: what's off, and what usually fixes it. */
export function describeCheck(c: PerfCheck): { title: string; help: string } {
  switch (c.kind) {
    case "unbalanced":
      return {
        title: `Gain entered as ${formatCurrency(c.gain)}. Balances and money in and out give ${formatCurrency(c.gain + c.amount)}.`,
        help: "Balances and money in and out give ending − beginning − added + paid out − moved in + fees. A difference is normal: balances and gains are often entered at different times, or the gain is the provider's own. Accept the difference to keep the gain as entered. Otherwise, Update Performance works it out again from the balances and money in and out.",
      };
    case "chain":
      return {
        title: `Starts ${money(c.amount)} ${c.amount > 0 ? "above" : "below"} ${c.previousYear}'s ending (${formatCurrency(c.previousEnding)})`,
        help: "A year should start where the last one ended; usually one side was corrected and the other wasn't. At year end use the statement's total value — a buy placed on the last day but settled after shows as shares plus negative cash.",
      };
    case "transfers":
      return {
        title: c.accepted
          ? "Moved money with no tracked other side"
          : `Moves between tracked accounts are off by ${money(c.amount)} this year`,
        help: "Money moved between two accounts tracked here goes on both: + where it arrived, − where it left. If one side is missing, add it. If it came from (or went to) an account you don't track, or crossed year end, accept it.",
      };
    case "snapshot":
      return {
        title: `Ending is ${money(c.amount)} ${c.amount > 0 ? "above" : "below"} the ${c.snapshotDate} snapshot (${formatCurrency(c.snapshotBalance)})`,
        help: "A year's ending usually matches its last snapshot. If the statement's total differs from the snapshot, correct whichever is wrong.",
      };
  }
}

/** New Snapshot's question about an account it adds, in the words Update Performance answers with. */
export const YEAR_START_QUESTION = {
  ask: "When did you get it?",
  hadBefore: (year: number) => `I had it before ${year}`,
  opened: (year: number) => `I opened it in ${year}`,
  missing: "Choose when you got it to continue",
};

/** Where the year starts for an account added during it, and the button for the other start. */
export const firstBalanceSays = (
  first: { balance: number; on: string },
  startsAtZero: boolean,
) => {
  const year = calendarYear(first.on);
  return startsAtZero
    ? {
        start: `The year starts at $0, as for an account opened in ${year}.`,
        change: `Had it before ${year}? Start at its first balance, ${formatCurrency(first.balance)}`,
      }
    : {
        start: `The year starts at the account's first balance, on ${formatDate(first.on, "medium")}. Money added before that day is already in it.`,
        change: `Opened it in ${year}? Start at $0`,
      };
};

/** The line under a year whose gains and balances are from different days. */
export const gainsBehindSays = ({ gainsOn, balancesOn }: GainsBehind) => ({
  gains: `Gains as of ${formatDate(gainsOn, "monthDay")}`,
  balances: `balances as of ${formatDate(balancesOn, "monthDay")}`,
  tip: "Update Performance to bring the gains up to date.",
});

/** Labels for stored Performance figures (account and yearly rows), as an
 *  edit preview lists what moved. */
export const PERF_STORED_FIELD_LABELS: Record<string, string> = {
  beginningBalance: "Beginning",
  totalContributions: "Added (you + employer)",
  employerContributions: "Employer added",
  distributions: "Paid out",
  rollovers: "Moved between accounts",
  fees: "Fees & taxes",
  yearlyGainLoss: "Gain/loss",
  endingBalance: "Ending",
  annualReturnPct: "Return",
  lifetimeGains: "Lifetime gains",
  lifetimeContributions: "Lifetime contributions",
  lifetimeMatch: "Lifetime employer money",
};

/** The two kinds of investment cost: fund costs (fund filings) and account fees (Performance
 *  Fees column). Never added together: fund costs are already inside the funds' prices. */
export const COST_KINDS = {
  fundCosts: {
    label: "Fund costs",
    help: "What your funds charge (their expense ratio), taken out of each fund's price every day. It's already in your returns and never appears as a charge on a statement. Shown as a yearly rate on today's balance.",
  },
  accountFees: {
    label: "Account fees",
    help: "Money charged to the account itself — recordkeeping, admin fees, tax withheld on dividends. Recorded in Performance's Fees column, so these are actual amounts for each year.",
  },
} as const;
