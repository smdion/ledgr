/** Housing and protection: the mortgage owed, the protection checklist, housing cost, paid-off home. */
import { HOUSING_COST_SHARE } from "@/lib/config/milestones";
import {
  MILESTONE_CHECKLIST_TODOS,
  PROTECTION_CHECKLIST_AGE,
} from "@/lib/config/milestone-checklist";
import { NO_MORTGAGE_OWED_HEADLINE } from "@/lib/config/display-labels";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { formatList } from "@/lib/utils/format-list";
import { result } from "@/lib/pure/advice/milestones/milestones.shared";
import { owedHomeResult } from "@/lib/pure/advice/milestones/paid-off-home";
import { termLifeNotNeeded } from "@/lib/pure/advice/milestones/term-life";
import type {
  MilestoneInput,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

/** A mortgage is owed: the active loan, or a balance in this year's figures without loan details. */
export function owesMortgage(
  input: MilestoneInput,
  now: MilestoneYear,
): boolean {
  return Boolean(input.mortgage?.active) || now.mortgageBalance > 0;
}

export function protection(
  input: MilestoneInput,
  now: MilestoneYear,
): MilestoneResult {
  const noTermLife = termLifeNotNeeded(input, now);
  const items = noTermLife
    ? (["will", "healthDirective"] as const)
    : (["will", "termLife", "healthDirective"] as const);
  const done = items.filter((k) => input.checklist[k] === true).length;
  return result("protection", {
    status:
      done === items.length
        ? "reached"
        : now.age < PROTECTION_CHECKLIST_AGE
          ? "onTrack"
          : "behind",
    value: { kind: "count", amount: done },
    target: { kind: "count", amount: items.length },
    progress: done / items.length,
    headline: `${done} of ${items.length} done: wills, ${noTermLife ? "" : "term life insurance, "}health-care directives`,
    note: noTermLife && `Term life insurance isn't needed: ${noTermLife}`,
    nextStep:
      done < items.length
        ? `Still to do: ${formatList(
            items
              .filter((k) => input.checklist[k] !== true)
              .map((k) => MILESTONE_CHECKLIST_TODOS[k]),
          )} — tick each off on Milestones once done`
        : null,
  });
}

/** `fooStep`: the FOO step the household is on (currentFooStep). */
export function housing(
  input: MilestoneInput,
  now: MilestoneYear,
  fooStep: number | null,
): MilestoneResult[] {
  const mortgage = input.mortgage;
  const out: MilestoneResult[] = [];
  const monthlyPay = now.grossIncome && now.grossIncome / 12;
  const hadMortgage =
    Boolean(mortgage) || input.years.some((y) => y.mortgageBalance > 0);
  if (!mortgage?.active || !monthlyPay) {
    out.push(
      result("housing", {
        status: "unknown",
        headline: mortgage?.active
          ? "Needs income"
          : owesMortgage(input, now)
            ? "Set up the mortgage to judge this"
            : NO_MORTGAGE_OWED_HEADLINE[hadMortgage ? "paidOff" : "none"],
      }),
    );
  } else {
    const share = mortgage.monthlyHousingCost / monthlyPay;
    out.push(
      result("housing", {
        status:
          share <= HOUSING_COST_SHARE.max
            ? "reached"
            : share <= HOUSING_COST_SHARE.stretch
              ? "onTrack"
              : "behind",
        value: { kind: "percent", amount: share },
        target: { kind: "percent", amount: HOUSING_COST_SHARE.max },
        headline: `Housing costs ${formatCurrency(mortgage.monthlyHousingCost, 0)}/mo, ${formatPercent(share, 1)} of gross pay`,
        note:
          share > HOUSING_COST_SHARE.max && share <= HOUSING_COST_SHARE.stretch
            ? `Over ${formatPercent(HOUSING_COST_SHARE.max)}, within Money Guy's high-cost-area allowance`
            : null,
        nextStep:
          share > HOUSING_COST_SHARE.max
            ? `Housing costs are over ${formatPercent(HOUSING_COST_SHARE.max)} of gross pay — hold them steady and raises bring them under over time`
            : null,
      }),
    );
  }

  if (!owesMortgage(input, now)) {
    let paidYear: number | null = null;
    for (let i = 1; i < input.years.length; i++) {
      if (
        input.years[i - 1]!.mortgageBalance > 0 &&
        input.years[i]!.mortgageBalance <= 0
      )
        paidYear = input.years[i]!.year;
    }
    out.push(
      hadMortgage
        ? result("paidOffHome", {
            status: "reached",
            headline: "Paid off",
            reachedYear: paidYear,
            note: paidYear ? `Paid off ${paidYear}` : null,
            achievements: paidYear
              ? [{ year: paidYear, label: "Mortgage paid off" }]
              : [],
          })
        : result("paidOffHome", {
            status: "unknown",
            headline: NO_MORTGAGE_OWED_HEADLINE.none,
          }),
    );
  } else {
    out.push(owedHomeResult(input, now, fooStep));
  }
  return out;
}
