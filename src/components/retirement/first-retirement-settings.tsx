"use client";

/**
 * A household's first retirement settings: the fields, the check before
 * sending and the save, shared by first-run setup and Profiles → Retirement.
 */
import { trpc } from "@/lib/trpc";
import { FormField } from "@/components/forms/form-field";
import { FormInput } from "@/components/forms/form-input";
import {
  DEFAULT_INFLATION_RATE,
  DEFAULT_RETURN_RATE,
  MAX_INFLATION_RATE,
  MAX_PLAN_END_AGE,
  MAX_RETIREMENT_AGE,
  MIN_INFLATION_RATE,
  MIN_PLAN_END_AGE,
  MIN_RETIREMENT_AGE,
} from "@/lib/constants";
import { SOCIAL_SECURITY_AMOUNT_LABEL } from "@/lib/config/display-labels/retirement-projection";
import { formatPercent } from "@/lib/utils/percent";
import { decimalToWhole, wholeToDecimal } from "./sections/helpers";

const FIELDS = [
  { key: "retirementAge", label: "Retirement age" },
  { key: "endAge", label: "Projection through age" },
  { key: "inflation", label: "Inflation (%)" },
  {
    key: "retirementBudget",
    label: "Retirement budget: yearly, in today's dollars",
  },
  {
    key: "socialSecurityPia",
    label: `Social Security: ${SOCIAL_SECURITY_AMOUNT_LABEL}`,
  },
] as const;

/** Each field's text as typed; blank is not entered. */
export type FirstRetirementValues = Record<
  (typeof FIELDS)[number]["key"],
  string
>;

/** Only inflation has a default: an amount nobody typed is never filled in. */
export const FIRST_RETIREMENT_VALUES: FirstRetirementValues = {
  retirementAge: "",
  endAge: "",
  inflation: decimalToWhole(String(DEFAULT_INFLATION_RATE)),
  retirementBudget: "",
  socialSecurityPia: "",
};

/** Whether the fields a save can't do without are typed. */
export const firstRetirementComplete = (values: FirstRetirementValues) =>
  values.retirementAge !== "" &&
  values.endAge !== "" &&
  wholeToDecimal(values.inflation) !== null;

const isWholeWithin = (typed: string, min: number, max: number) =>
  Number.isInteger(Number(typed)) &&
  Number(typed) >= min &&
  Number(typed) <= max;

/** What is wrong with the values, in words; null when they can be sent. The ranges are
 *  `retirementSettingsInput`'s, so its refusal is said in words before sending. The server takes a
 *  last age at or below the retirement age; no plan can use one. */
export function firstRetirementProblem(
  values: FirstRetirementValues,
): string | null {
  if (!firstRetirementComplete(values))
    return "Enter the retirement age, the projection's last age and inflation to continue";
  if (
    !isWholeWithin(values.retirementAge, MIN_RETIREMENT_AGE, MAX_RETIREMENT_AGE)
  )
    return `Retirement age must be a whole number from ${MIN_RETIREMENT_AGE} to ${MAX_RETIREMENT_AGE}`;
  if (!isWholeWithin(values.endAge, MIN_PLAN_END_AGE, MAX_PLAN_END_AGE))
    return `Projection through age must be a whole number from ${MIN_PLAN_END_AGE} to ${MAX_PLAN_END_AGE}`;
  if (Number(values.endAge) <= Number(values.retirementAge))
    return "Projection through age must be above the retirement age";
  const inflation = Number(wholeToDecimal(values.inflation));
  if (inflation < MIN_INFLATION_RATE || inflation > MAX_INFLATION_RATE)
    return `Inflation must be from ${formatPercent(MIN_INFLATION_RATE)} to ${formatPercent(MAX_INFLATION_RATE)}`;
  if (
    Number(values.retirementBudget) < 0 ||
    Number(values.socialSecurityPia) < 0
  )
    return "Amounts can't be below 0";
  return null;
}

/** The checked values as a save sends them: the first settings row, and the profile's budget. */
export const firstRetirementAnswers = (values: FirstRetirementValues) => ({
  settings: {
    retirementAge: Number(values.retirementAge),
    endAge: Number(values.endAge),
    // Every row stores one; no projection reads it (growth comes from
    // the profile's growth model).
    returnAfterRetirement: String(DEFAULT_RETURN_RATE),
    annualInflation: wholeToDecimal(values.inflation) ?? undefined,
    // Blank is left out: the saver's row stores no amount ("Not entered"). A typed 0 is sent.
    socialSecurityPia: values.socialSecurityPia || undefined,
  },
  // Blank is left out here too: the profile then reads the active Budget profile.
  retirementBudgetAmount:
    values.retirementBudget === ""
      ? undefined
      : Number(values.retirementBudget),
});

/** Saves `values` as the household's first Retirement Profile, through the primary person. */
export function useFirstRetirementSave() {
  const createSettings =
    trpc.retirement.retirementSettings.upsert.useMutation();
  const updateProfile = trpc.retirement.retirementProfiles.update.useMutation();
  return async (personId: number, values: FirstRetirementValues) => {
    const { settings, retirementBudgetAmount } = firstRetirementAnswers(values);
    const saved = await createSettings.mutateAsync({ personId, ...settings });
    if (retirementBudgetAmount !== undefined && saved?.profileId != null)
      await updateProfile.mutateAsync({
        id: saved.profileId,
        retirementBudgetAmount,
      });
  };
}

export function FirstRetirementFields({
  values,
  setValues,
  primaryName,
}: {
  values: FirstRetirementValues;
  setValues: (values: FirstRetirementValues) => void;
  /** Whose Social Security the amount is, whoever is filling the form in. */
  primaryName: string;
}) {
  return (
    <>
      {FIELDS.map(({ key, label }) => (
        <FormField key={key} label={label}>
          <FormInput
            type="number"
            step="any"
            value={values[key]}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
          />
        </FormField>
      ))}
      <p className="text-faint text-sm">
        The Retirement budget is what you&apos;ll spend in a year of retirement.
        Social Security pays part of it. Leave it blank to use your Budget
        profile. With neither, the plan has no answer.
      </p>
      <p className="text-faint text-sm">
        Everyone starts with these ages and inflation. The Social Security
        amount is {primaryName}&apos;s only. It is on their statement at
        ssa.gov. If you don&apos;t know it yet, leave it blank: the plan then
        says &ldquo;Social Security not entered&rdquo; until it is entered. Type
        0 if {primaryName} will get none.
      </p>
    </>
  );
}
