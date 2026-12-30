/**
 * What a year's close keeps of the readings the pages show (`YearCloseRecord`). Each function
 * takes one reading as it stands and keeps the parts that can't be rebuilt later.
 */
import type { AccountCategory } from "@/lib/config/account-types";
import type {
  EmployerMatchType,
  MatchTaxTreatment,
} from "@/lib/config/enum-values";
import type {
  RecordedMatchTerms,
  TakeHomeGap,
  YearCloseRecord,
} from "@/lib/db/shapes/year-close-record";
import { parseEmployerMatch } from "@/lib/pure/contributions/contribution-amount";
import {
  matchedSiblings,
  storedMatchRate,
} from "@/lib/pure/contributions/employer-match";
import type { AssetMixReading } from "@/lib/pure/investments/asset-mix-reading";
import type { RunState } from "@/lib/pure/readings/reading-state";
import type { PlanVerdictReading } from "@/lib/pure/retirement/plan-verdict-reading";
import { roundToCents } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";

const NOT_SET_UP = { status: "notRecorded", reason: "notSetUp" } as const;

/** Which closes keep a record: the year in progress and the one just ended. Today's plan and
 *  pay say nothing about an older one. */
export function yearGetsCloseRecord(year: number, thisYear: number): boolean {
  return year === thisYear || year === thisYear - 1;
}

/** The plan verdict reading, with the preset its Simulation ran on. */
export function recordedVerdict(
  reading: PlanVerdictReading,
  run: RunState,
): YearCloseRecord["verdict"] {
  const { baseline, simulated, leads } = reading;
  const { kind } = reading.verdict;
  if (kind === "notConfigured" || "absent" in baseline) return NOT_SET_UP;
  return {
    status: "recorded",
    kind,
    leads,
    notes: [...reading.notes],
    projection: {
      firstYear: reading.asOf?.year ?? null,
      endYear: baseline.endYear,
      holds: baseline.holds,
      failure: baseline.failure && {
        year: baseline.failure.year,
        reason: baseline.failure.reason,
      },
    },
    simulation: simulated.absent
      ? { absent: simulated.absent }
      : {
          successRate: simulated.successRate,
          bar: simulated.bar,
          ranAt: simulated.ranAt,
          preset: run.status === "ran" ? run.preset : null,
          failure: simulated.failure && {
            year: simulated.failure.year,
            reason: simulated.failure.reason,
          },
        },
  };
}

/** The asset mix reading's target: each class that has one. */
export function recordedTargetMix({
  target,
  classes,
}: Pick<AssetMixReading, "target" | "classes">): YearCloseRecord["targetMix"] {
  const { key, label, source, profile, mixIssue, pickNote } = target.glidePath;
  const cantBeUsed = { status: "notRecorded", reason: "cantBeUsed" } as const;
  if (profile === null) return NOT_SET_UP;
  if (pickNote !== null) return cantBeUsed;
  // No growth choice made yet, so there is no target.
  if (key === null) return NOT_SET_UP;
  if (mixIssue !== "none") return cantBeUsed;
  const targeted = classes.flatMap((c) =>
    c.targetPct === null ? [] : [{ name: c.name, target: c.targetPct }],
  );
  if (targeted.length === 0) return NOT_SET_UP;
  return {
    status: "recorded",
    glidePath: { key, label, source },
    age: target.age,
    classes: targeted,
  };
}

/** One contribution account with the active profile applied, and its shown names. */
export type MatchRow = Parameters<typeof matchedSiblings>[0][number] & {
  account: string;
  person: string | null;
  accountType: AccountCategory;
  employerMatchType: EmployerMatchType | null;
  matchTypeUnrecognised?: true;
  employerMatchValue: string | number | null;
  employerMaxMatchPct: string | number | null;
  employerMatchRate: unknown;
  employerMatchTaxTreatment: MatchTaxTreatment;
};

function termsOf(
  row: MatchRow,
): RecordedMatchTerms["accounts"][number]["terms"] | null {
  if (row.matchTypeUnrecognised) return { kind: "unreadable" };
  if ((row.employerMatchType ?? "none") === "none") return null;
  const rate = storedMatchRate(row.employerMatchRate);
  const match = parseEmployerMatch(
    row.employerMatchType,
    toNumber(row.employerMatchValue),
    toNumber(row.employerMaxMatchPct),
    rate,
  );
  const hasNoAmount =
    row.employerMatchValue === null && (rate === null || match.kind === "flat");
  if (match.kind === "none" || hasNoAmount) return { kind: "unreadable" };
  if (match.kind === "flat")
    return { kind: "flat", perYear: roundToCents(match.perYear) };
  return {
    kind: "percent",
    rate: match.rate,
    capOfPay: match.capOfPay.kind === "none" ? null : match.capOfPay.amount,
  };
}

/** Each account's match terms as Ledgr applies them: of the rows one plan matches together,
 *  only the row whose terms count. An account with no match is left out. */
export function recordedMatchTerms(
  rows: readonly MatchRow[],
  { pricedFor, complete }: Pick<RecordedMatchTerms, "pricedFor" | "complete">,
): YearCloseRecord["matchTerms"] {
  const ignored = new Set(matchedSiblings(rows).flatMap((g) => g.ignored));
  return {
    status: "recorded",
    pricedFor,
    complete,
    accounts: rows.flatMap((row) => {
      const terms = ignored.has(row.id) ? null : termsOf(row);
      if (terms === null) return [];
      return [
        {
          account: row.account,
          person: row.person,
          accountType: row.accountType,
          taxTreatment: row.employerMatchTaxTreatment,
          terms,
        },
      ];
    }),
  };
}

type TakeHome = { gross: number; netRegular: number; netBonus: number };

/** The parts of the paycheck summary the record reads. */
export type YearPay = {
  taxYear: number;
  householdIncome: TakeHome | null;
  unknownTypeNotes: readonly string[];
  people: readonly {
    person: { name: string };
    job: object | null;
    paycheck: object | null;
    earnings: TakeHome | null;
    yearPayNote?: object | null;
    bonusNotCounted: readonly string[];
    unpricedNotes: readonly string[];
    incompleteAccountIds: readonly number[];
  }[];
};

function takeHomeGaps(p: YearPay["people"][number]): TakeHomeGap[] {
  const gaps: [TakeHomeGap, boolean][] = [
    ["payNotSetUp", p.job !== null && p.paycheck === null],
    ["startedThisYear", Boolean(p.yearPayNote)],
    ["bonusNotCounted", p.bonusNotCounted.length > 0],
    ["otherJobNotPriced", p.unpricedNotes.length > 0],
    [
      "contributionNotSet",
      p.earnings !== null && p.incompleteAccountIds.length > 0,
    ],
  ];
  return gaps.flatMap(([gap, applies]) => (applies ? [gap] : []));
}

/** The household's take-home for the year, each person's, and whose pay is missing or partial. */
export function recordedTakeHome(
  { taxYear, householdIncome, people, unknownTypeNotes }: YearPay,
  pricedFor: string,
): YearCloseRecord["takeHome"] {
  const leftOut = people.flatMap((p) => {
    const why = takeHomeGaps(p);
    return why.length > 0 ? [{ person: p.person.name, why }] : [];
  });
  if (!householdIncome)
    return {
      status: "notRecorded",
      reason: leftOut.length > 0 ? "notSetUp" : "noPay",
    };
  const net = (pay: TakeHome) => ({
    regular: roundToCents(pay.netRegular),
    bonus: roundToCents(pay.netBonus),
  });
  return {
    status: "recorded",
    pricedFor,
    estimate: true,
    taxes: "federal",
    taxYear,
    gross: roundToCents(householdIncome.gross),
    ...net(householdIncome),
    people: people.flatMap((p) =>
      p.earnings ? [{ person: p.person.name, ...net(p.earnings) }] : [],
    ),
    leftOut,
    notes: [...unknownTypeNotes],
  };
}
