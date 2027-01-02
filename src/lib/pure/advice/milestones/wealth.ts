/** Wealth: the wealth formula's score and the income-multiple checkpoints. */
import { type IncomeCheckpoint } from "@/lib/config/milestones";
import {
  WEALTH_FORMULA_MULTIPLIER,
  WEALTH_TIER_PAW_MIN,
} from "@/lib/constants";
import { wealthScoreTier } from "@/lib/config/display-labels";
import {
  formatCurrency,
  formatNumber,
  formatWealthScore,
} from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import {
  firstProjectedYear,
  firstReachedYear,
  firstYearAtLeast,
  incomeMultipleTarget,
  reachedNote,
  result,
  unsplitYearsNote,
} from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneInput,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

/** A multiple to one decimal, e.g. `1.5×`. */
const multiple = (n: number) => `${formatNumber(n, 1)}×`;

/** The net worth that scores 2× at this year's age and income; null when the score can't give one. */
export function prodigiousNetWorth(
  now: Pick<MilestoneYear, "netWorth" | "wealthScore">,
): number | null {
  if (now.wealthScore === null) return null;
  const expectedNetWorth = safeDivide(now.netWorth, now.wealthScore, 0);
  return expectedNetWorth > 0
    ? expectedNetWorth * WEALTH_FORMULA_MULTIPLIER
    : null;
}

export function wealthFormula(
  input: MilestoneInput,
  now: MilestoneYear,
): MilestoneResult {
  const score = now.wealthScore;
  // Not `now.grossIncome`: the score averages the pay on record, which can hold without a job today.
  if (score === null || now.age <= 0) {
    return result("wealthFormula", {
      status: "unknown",
      headline: "Needs income and birth dates",
    });
  }
  const tier = wealthScoreTier(score);
  const reachedYear = firstReachedYear(
    input.years,
    (y) => y.wealthScore !== null && y.wealthScore >= WEALTH_TIER_PAW_MIN,
  );
  const pawNetWorth = prodigiousNetWorth(now);
  return result("wealthFormula", {
    status:
      tier.tier === "paw"
        ? "reached"
        : tier.tier === "below"
          ? "behind"
          : "onTrack",
    value: { kind: "multiple", amount: score },
    target: { kind: "multiple", amount: WEALTH_TIER_PAW_MIN },
    progress: Math.max(0, Math.min(1, score / WEALTH_TIER_PAW_MIN)),
    headline: `${formatWealthScore(score)} · ${tier.label}`,
    short: tier.shortLabel,
    reachedYear,
    note:
      reachedYear !== null
        ? reachedNote(reachedYear, input.years, tier.tier === "paw")
        : null,
    nextStep:
      tier.tier !== "paw" && pawNetWorth !== null
        ? `PAW at ${formatCurrency(pawNetWorth, 0)} net worth — ${formatCurrency(Math.max(0, pawNetWorth - now.netWorth), 0)} to go`
        : null,
    achievements:
      reachedYear !== null
        ? [
            {
              year: reachedYear,
              label: "Prodigious Accumulator",
              isBelowNow: tier.tier !== "paw",
            },
          ]
        : [],
  });
}

export function checkpoints(
  id: "moneyGuyCheckpoints" | "fidelityCheckpoints",
  table: readonly IncomeCheckpoint[],
  input: MilestoneInput,
  now: MilestoneYear,
  balance: (y: MilestoneYear) => number | null,
): MilestoneResult {
  const ratio = (y: MilestoneYear) => {
    const saved = balance(y);
    if (saved === null || y.grossIncome === null) return null;
    return y.grossIncome > 0 ? saved / y.grossIncome : 0;
  };
  const current = ratio(now);
  if (current === null || !now.grossIncome || now.age <= 0) {
    return result(id, {
      status: "unknown",
      headline:
        balance(now) === null
          ? "Retirement savings not known"
          : "Needs income and birth dates",
      note: unsplitYearsNote(input.years, balance),
    });
  }
  const target = incomeMultipleTarget(table, now.age);
  const labelOf = (cp: IncomeCheckpoint) =>
    `${multiple(cp.multiple)} income${id === "fidelityCheckpoints" ? " (Fidelity)" : ""}`;
  const achievements = table.flatMap((cp) => {
    const year = firstYearAtLeast(input.years, ratio, () => cp.multiple);
    return year !== null
      ? [{ year, label: labelOf(cp), isBelowNow: current < cp.multiple }]
      : [];
  });
  const last = table[table.length - 1]!;
  const next = table.find((cp) => current < cp.multiple) ?? null;
  // Projected liquid ÷ pay: Money Guy only (no retirement-only projection).
  const expected =
    next && id === "moneyGuyCheckpoints" && input.projection
      ? firstProjectedYear(
          input.projection.years,
          input.asOfYear,
          (y) =>
            y.salary !== null &&
            y.salary > 0 &&
            y.liquid / y.salary >= next.multiple,
        )
      : null;
  const highest = achievements[achievements.length - 1] ?? null;
  // What the multiple counts, so the line reads on its own.
  const counted =
    id === "fidelityCheckpoints" ? "saved for retirement" : "invested";
  const notes = [
    highest ? `${highest.label} reached ${highest.year}` : null,
    next
      ? `next ${multiple(next.multiple)} by ${next.age}${
          expected ? ` — on pace for ${expected.year}` : ""
        }`
      : null,
    unsplitYearsNote(input.years, balance),
  ].filter(Boolean);
  return result(id, {
    status:
      current >= last.multiple
        ? "reached"
        : current >= target
          ? "onTrack"
          : "behind",
    value: { kind: "multiple", amount: current },
    target: { kind: "multiple", amount: target },
    progress: Math.min(1, safeDivide(current, target, 1)),
    headline: `${multiple(current)} your income ${counted}; ${multiple(target)} is the target for your household's average age, ${Math.round(now.age)}`,
    note: notes.length ? notes.join(" · ") : null,
    nextStep:
      current < target
        ? `${formatCurrency((target - current) * now.grossIncome, 0)} more ${counted} reaches ${multiple(target)} your income, the target for your household's average age, ${Math.round(now.age)}`
        : null,
    impact:
      current < target
        ? { kind: "oneTime", amount: (target - current) * now.grossIncome }
        : null,
    reachedYear: highest?.year ?? null,
    expectedYear: expected?.year ?? null,
    expectedAge: expected?.age ?? null,
    expectedLabel: next ? labelOf(next) : undefined,
    achievements,
  });
}
