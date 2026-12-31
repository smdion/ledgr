/** A Retirement Profile's saved values, each checked against what its own save takes. */
import { z } from "zod/v4";
import type * as schema from "@/lib/db/schema";
import { FI_SPENDING_VALUES } from "@/lib/config/fi-spending";
import { isOwnRatePick } from "@/lib/config/glide-path-picks";
import type { StoredProblem } from "@/lib/config/stored-problems";
import {
  MAX_INFLATION_RATE,
  MAX_POST_RETIREMENT_RAISE,
  MAX_TAX_MULTIPLIER,
  MIN_INFLATION_RATE,
  MIN_POST_RETIREMENT_RAISE,
} from "@/lib/constants";
import { GLIDE_PATH_KEYS } from "@/lib/constants/glide-path";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { formatPercent, formatTrimmedPercent } from "@/lib/utils/percent";
import { storedAmount, storedColumn } from "@/lib/utils/stored-integer";
import {
  retirementSettingsInput,
  salaryRaiseInput,
} from "@/server/services/profiles/retirement-settings";

/** One saved field: what a save takes, and how a message names it and refuses another value. */
type StoredField = {
  says: string;
  shape: z.ZodType;
  why: string;
  quote: (value: unknown) => string;
};

/** A stored value as a message quotes it, cut at 40 characters. */
function quoted(value: unknown): string {
  const text =
    typeof value === "string" ? value : String(JSON.stringify(value));
  return `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`;
}
const quotedRate = (value: unknown) =>
  typeof value === "string" && Number.isFinite(Number(value))
    ? formatTrimmedPercent(Number(value))
    : quoted(value);

const choice = (says: string, shape: z.ZodType): StoredField => ({
  says,
  shape,
  why: "which isn't a choice in Ledgr",
  quote: quoted,
});
const readable = (says: string, shape: z.ZodType): StoredField => ({
  says,
  shape,
  why: "which Ledgr can't read",
  quote: quoted,
});
const rate = (
  says: string,
  shape: z.ZodType,
  min: number,
  max: number,
): StoredField => ({
  says,
  shape,
  why: `which is outside ${formatPercent(min)} to ${formatPercent(max)}`,
  quote: quotedRate,
});

const saves = retirementSettingsInput.shape;
const SETTINGS_FIELDS = {
  withdrawalStrategy: choice("spending strategy is", saves.withdrawalStrategy),
  withdrawalRoutingMode: choice(
    "withdrawal routing is",
    saves.withdrawalRoutingMode,
  ),
  filingStatus: choice("filing status is", saves.filingStatus),
  withdrawalOrder: readable("withdrawal order is", saves.withdrawalOrder),
  withdrawalSplits: readable("withdrawal splits are", saves.withdrawalSplits),
  annualInflation: rate(
    "inflation rate is",
    saves.annualInflation,
    MIN_INFLATION_RATE,
    MAX_INFLATION_RATE,
  ),
  spendingRaise: rate(
    "spending raise is",
    saves.spendingRaise,
    MIN_POST_RETIREMENT_RAISE,
    MAX_POST_RETIREMENT_RAISE,
  ),
  taxMultiplier: {
    says: "tax multiplier is",
    shape: saves.taxMultiplier,
    why: `which is outside 0 to ${MAX_TAX_MULTIPLIER}`,
    quote: quoted,
  },
};

const GROWTH_FIELD = {
  growthChoice: choice("growth choice is", z.enum(GLIDE_PATH_KEYS).nullable()),
};
const RETURNS_FIELD = {
  returnSource: choice("returns choice is", z.enum(RETURN_SOURCES)),
};

/** The Retirement budget and the FI target's choice, which Net Worth reads without the plan. */
const SPENDING_FIELDS = {
  fiSpending: choice("FI target spending is", z.enum(FI_SPENDING_VALUES)),
  retirementBudgetColumn: readable(
    "Retirement budget column is",
    z.unknown().refine((v) => v === null || storedColumn(v, null) !== null),
  ),
  retirementBudgetAmount: readable(
    "Retirement budget amount is",
    z.unknown().refine((v) => v === null || storedAmount(v, null) !== null),
  ),
};

function fieldProblems(
  record: string,
  fields: Readonly<Record<string, StoredField>>,
  row: object,
): StoredProblem[] {
  const stored = new Map<string, unknown>(Object.entries(row));
  return Object.entries(fields).flatMap(
    ([key, { says, shape, why, quote }]) => {
      const value = stored.get(key);
      if (shape.safeParse(value).success) return [];
      const problem = `the ${says} saved as ${quote(value)}, ${why}`;
      return [{ record, problem, fix: "retirement" as const }];
    },
  );
}

type ProfileRow = typeof schema.retirementProfiles.$inferSelect;
export type RetirementRows = {
  profile: ProfileRow | undefined;
  settings: typeof schema.retirementSettings.$inferSelect | undefined;
  profilePeople: readonly {
    personId: number;
    salaryAnnualIncrease: string | null;
  }[];
  people: readonly { id: number; name: string }[];
};

const recordOf = (profile: ProfileRow) =>
  `Retirement Profile "${profile.name}"`;

/** What a profile grows at. A growth choice with rates of its own reads no returns choice, and its
 *  picker is off, so another value there stops nothing. */
export function growthProblems(
  profile: ProfileRow | null | undefined,
): StoredProblem[] {
  if (!profile) return [];
  const record = recordOf(profile);
  const { data: growth } = z
    .enum(GLIDE_PATH_KEYS)
    .safeParse(profile.growthChoice);
  return [
    ...fieldProblems(record, GROWTH_FIELD, profile),
    ...(growth && isOwnRatePick(growth)
      ? []
      : fieldProblems(record, RETURNS_FIELD, profile)),
  ];
}

/** What the FI target reads of a profile. A typed Retirement budget is used before its column, so
 *  another column there stops nothing. */
export function spendingProblems(
  profile: ProfileRow | undefined,
): StoredProblem[] {
  if (!profile) return [];
  const { retirementBudgetColumn, ...others } = SPENDING_FIELDS;
  const typed = storedAmount(profile.retirementBudgetAmount, null) !== null;
  return fieldProblems(
    recordOf(profile),
    typed ? others : { ...others, retirementBudgetColumn },
    profile,
  );
}

/** A profile's settings, its own fields and each person's raise. */
export function retirementProblems({
  profile,
  settings,
  profilePeople,
  people,
}: RetirementRows): StoredProblem[] {
  if (!profile) return [];
  const record = recordOf(profile);
  const raise = salaryRaiseInput.nullable();
  return [
    ...(settings ? fieldProblems(record, SETTINGS_FIELDS, settings) : []),
    ...growthProblems(profile),
    ...spendingProblems(profile),
    ...profilePeople.flatMap(({ personId, salaryAnnualIncrease: saved }) => {
      const name = people.find((p) => p.id === personId)?.name;
      if (name === undefined || raise.safeParse(saved).success) return [];
      const problem = `${name}'s raise is saved as ${quotedRate(saved)}, which is below -100%`;
      return [{ record, problem, fix: "retirement" as const }];
    }),
  ];
}

/** Each year of a profile's Changes by year that can't be read (`savedSetRows`). */
export const changesByYearProblems = (
  profile: ProfileRow | undefined,
  years: readonly string[],
): StoredProblem[] =>
  profile
    ? years.map((year) => ({
        record: recordOf(profile),
        problem: `${year} in Changes by year is saved in a form Ledgr can't read`,
        fix: "changesByYear",
      }))
    : [];
