/** Shared helpers for retirement section components. */
import { DEFAULT_ROTH_BRACKET_TARGET } from "@/lib/constants";
import {
  RAISE_WORDS,
  SOCIAL_SECURITY_NOT_ENTERED,
} from "@/lib/config/display-labels/retirement-projection";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { buildSettingsPatch } from "./settings-patch";
import type { PerPersonSettings, Settings, UpsertSettingsInput } from "./types";

/** Each person's values; the household's own when there is no per-person list. */
export const bandPeople = (settings: Settings, perPerson: PerPersonSettings) =>
  perPerson?.length
    ? perPerson
    : [
        {
          personId: settings.personId,
          name: "",
          retirementAge: settings.ownRetirementAge,
          endAge: settings.ownEndAge,
          ssStartAge: settings.ssStartAge,
          socialSecurityPia: settings.socialSecurityPia,
        },
      ];

/** Each person's retirement age, "Ann 62, Bo 60"; one person's is the age alone. */
export const retirementAgesText = (
  people: readonly { name: string; retirementAge: number }[],
): string =>
  people.length === 1
    ? String(people[0]?.retirementAge)
    : people.map((p) => `${p.name} ${p.retirementAge}`).join(", ");

/** Convert a decimal string (e.g. '0.04') to a whole-number string for display ('4'). */
export function decimalToWhole(v: string): string {
  const n = parseFloat(v);
  if (isNaN(n)) return "0";
  return String(Math.round(n * 10000) / 100); // 0.04 → 4
}

/** A raise rate as an edit field's whole-number text; none stored is empty. */
export function raiseRateField(v: string | null): string {
  return v == null ? "" : decimalToWhole(v);
}

/** The edit field's text as shown: a percent, or "Follow inflation (3.00%)" when empty, with the
 *  plan's inflation (a fraction). */
export function raiseRateLabel(v: string, annualInflation: string): string {
  return v === ""
    ? `${RAISE_WORDS.followInflation} (${formatPercent(Number(annualInflation), 2)})`
    : formatPercent(Number(v) / 100, 2);
}

/** A monthly Social Security edit field as shown: dollars a month, or "Not entered" when empty. */
export function monthlyBenefitLabel(v: string): string {
  return v === ""
    ? SOCIAL_SECURITY_NOT_ENTERED
    : `${formatCurrency(Number(v))}/mo`;
}

/** The save for that field's text: cleared is null ("Not entered"), an amount of $0 or more is
 *  itself. Anything else saves nothing (null). */
export function monthlyBenefitPatch(
  v: string,
): { socialSecurityPia: string | null } | null {
  if (v === "") return { socialSecurityPia: null };
  const amount = parseFloat(v);
  return amount >= 0 ? { socialSecurityPia: String(amount) } : null;
}

/** Convert a whole-number string (e.g. '4') to a decimal string for storage ('0.04').
 *  Text with no number (a cleared field) is null: no edit, never 0. */
export function wholeToDecimal(v: string): string | null {
  const n = parseFloat(v);
  if (isNaN(n)) return null;
  return String(Math.round(n * 100) / 10000); // 4 → 0.04
}

/** The payload for one percent field typed as a whole number ("4" → 0.04); a
 *  cleared field (no number) is null: no edit. */
export function buildPercentPatch(
  current: Settings,
  field: string,
  wholePercent: string,
): UpsertSettingsInput | null {
  const decimal = wholeToDecimal(wholePercent);
  return decimal == null
    ? null
    : buildSettingsPatch(current, { [field]: decimal });
}

/** The inflation rate a field edits, as a whole percent: the stored one, so a save of the rate
 *  the plan is held to is a change. */
export const storedInflationPercent = (settings: Settings): string =>
  decimalToWhole(settings.inflationHeld?.stored ?? settings.annualInflation);

/** A stored Roth bracket target as a number: null or undefined gives the
 *  default; an empty string gives 0, as `Number("")` does. */
export function rothTargetOf(stored: string | null | undefined): number {
  return Number(stored ?? DEFAULT_ROTH_BRACKET_TARGET);
}
