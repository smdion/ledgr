/**
 * What closing a year records because it can't be rebuilt later (`year_close_records.record`): the
 * plan's verdict, the target mix, the employer match terms and the take-home estimate, as the
 * pages gave them that day. Names are copied: the row they name can be renamed or deleted.
 */
import type { AccountCategory } from "@/lib/config/account-types";
import type { PLAN_VERDICT_SENTENCES } from "@/lib/config/display-labels/plan-verdict-sentences";
import type { FALLS_SHORT_REASONS } from "@/lib/config/display-labels/strategy-comparison";
import type { MatchTaxTreatment } from "@/lib/config/enum-values";
import type { MixSource } from "@/lib/config/published-mix";
import type { SimulationPresetKey } from "@/lib/constants";
import type { GlidePathKey } from "@/lib/constants/glide-path";

/** A part as recorded, or why there is none (`failed`: its reading threw). Missing is never $0. */
export type RecordedPart<Kept, Why extends string> =
  | ({ status: "recorded" } & Kept)
  | { status: "notRecorded"; reason: "failed" | Why };

type FailureReason = keyof typeof FALLS_SHORT_REASONS;

/** The plan's verdict on the day of the close, as Retirement shows it. */
export type RecordedVerdict = {
  kind: Exclude<keyof typeof PLAN_VERDICT_SENTENCES, "notConfigured">;
  leads: "baseline" | "simulated" | "none";
  /** The reading's own notes that day. */
  notes: string[];
  /** The Projection at fixed returns. */
  projection: {
    firstYear: number | null;
    endYear: number | null;
    holds: boolean;
    failure: { year: number; reason: FailureReason } | null;
  };
  /** The Simulation's last run on that day's plan; the rates are fractions. */
  simulation:
    | {
        successRate: number;
        bar: number;
        ranAt: string | null;
        preset: SimulationPresetKey | null;
        failure: { year: number; reason: FailureReason | null } | null;
      }
    | { absent: "notRun" | "notConfigured" };
};

/** The target mix on the day of the close; each target is a fraction. */
export type RecordedTargetMix = {
  glidePath: { key: GlidePathKey; label: string; source: MixSource | null };
  age: number | null;
  classes: { name: string; target: number }[];
};

/** One account's employer match: a rate on each contributed dollar up to a share of pay (both
 *  fractions; a null cap is no cap), dollars a year, or terms Ledgr can't read (an unknown
 *  stored type, or a type whose figures are missing or below 0). */
type RecordedMatch =
  | { kind: "percent"; rate: number; capOfPay: number | null }
  | { kind: "flat"; perYear: number }
  | { kind: "unreadable" };

/** `pricedFor` (YYYY-MM-DD): the day whose jobs these are, Dec 31 for a year that has ended. The
 *  terms are the profiles' on the day of the close. `complete` is false when an account has no
 *  contribution set, or an entry or account couldn't be read: a match can be missing. */
export type RecordedMatchTerms = {
  pricedFor: string;
  complete: boolean;
  accounts: {
    account: string;
    person: string | null;
    accountType: AccountCategory;
    taxTreatment: MatchTaxTreatment;
    terms: RecordedMatch;
  }[];
};

/** Why a person's pay is missing from the estimate or counts only part of their year. */
export const TAKE_HOME_GAPS = [
  "payNotSetUp",
  "startedThisYear",
  "bonusNotCounted",
  "otherJobNotPriced",
  "contributionNotSet",
] as const;
export type TakeHomeGap = (typeof TAKE_HOME_GAPS)[number];

/** The year's take-home, estimated from the active profiles for `pricedFor`'s year. */
export type RecordedTakeHome = {
  pricedFor: string;
  estimate: true;
  /** State and local income tax aren't taken out. */
  taxes: "federal";
  /** The year of the tax tables used. */
  taxYear: number;
  gross: number;
  regular: number;
  bonus: number;
  people: { person: string; regular: number; bonus: number }[];
  leftOut: { person: string; why: TakeHomeGap[] }[];
  /** The Paycheck page's notes that day, such as an account it can't count. */
  notes: string[];
};

export type YearCloseRecord = {
  /** The active profiles' names; null when they couldn't be read. */
  profiles: {
    retirement: string | null;
    salary: string | null;
    contribution: string | null;
    budget: string | null;
  } | null;
  verdict: RecordedPart<RecordedVerdict, "notSetUp">;
  /** `cantBeUsed`: the stored glide path or its mix can't be used. */
  targetMix: RecordedPart<RecordedTargetMix, "notSetUp" | "cantBeUsed">;
  matchTerms: RecordedPart<RecordedMatchTerms, "notSetUp">;
  /** `noPay`: no one has a job in the year. */
  takeHome: RecordedPart<RecordedTakeHome, "notSetUp" | "noPay">;
};
