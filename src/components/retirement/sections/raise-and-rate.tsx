/**
 * Spending raise + Withdrawal Rate row. Each input is dimmed and read-only per the active
 * strategy's `spendingRule`: the raise unless later years grow by it, the rate unless year 1
 * spends the Retirement budget; the rate label reads "Withdrawal Rate" for `yearOne: "budget"`.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { seedsFromBudget } from "@/lib/config/withdrawal-strategies";
import {
  RAISE_WORDS,
  spendingRaiseHelp,
} from "@/lib/config/display-labels/retirement-projection";
import { NO_RAISE_WORDS } from "@/lib/config/display-labels/strategy-spending";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { formatPercent } from "@/lib/utils/format";
import type { Settings, IsEditable, UpsertSettingsMutation } from "./types";
import { buildPercentPatch, decimalToWhole } from "./helpers";
import { RaiseControl } from "./raise-control";

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  isEditable: IsEditable;
};

export function RaiseAndRateSection({
  settings,
  upsertSettings,
  isEditable,
}: Props) {
  const meta = runningStrategyConfig(settings.withdrawalStrategy);
  const { yearOne } = meta.spendingRule;
  const use = retirementBudgetUse(meta.spendingRule);
  const budgetSeeded = seedsFromBudget(meta.spendingRule);
  return (
    <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
      <div className={use !== "year_one_and_later" ? "opacity-40" : ""}>
        <span className="text-muted">
          {RAISE_WORDS.spending}
          <HelpTip
            text={
              use === "year_one_and_later"
                ? spendingRaiseHelp(Number(settings.annualInflation))
                : `${meta.label}'s spending ${NO_RAISE_WORDS[use]}, not by this raise. Roth conversion sizing still grows your need by it.`
            }
          />
        </span>
        <div className="font-medium">
          <RaiseControl
            settings={settings}
            upsertSettings={upsertSettings}
            editable={isEditable && use === "year_one_and_later"}
            className="text-sm"
          />
        </div>
      </div>
      <div className={!budgetSeeded ? "opacity-40" : ""}>
        <span className="text-muted">
          {yearOne === "budget" ? "Withdrawal Rate" : "Initial Withdrawal Rate"}
          <HelpTip
            text={
              !budgetSeeded
                ? `Not used by ${meta.label} — this strategy computes spending from its own formula (${yearOne === "formula" ? "IRS factors" : "base percentage of portfolio"}).`
                : yearOne === "budget_anchor"
                  ? `Not used by ${meta.label}: it sets its own starting rate from your Retirement budget (less Social Security, over the balance) and defends it. Used only by the Initial Rate scenario and the FI target.`
                  : `Not used by ${meta.label}: your Retirement budget sets year 1. Used only by the Initial Rate scenario and the FI target.`
            }
          />
        </span>
        <div className="font-medium">
          <InlineEdit
            value={decimalToWhole(settings.withdrawalRate)}
            onSave={(v) => {
              const patch = buildPercentPatch(settings, "withdrawalRate", v);
              if (patch) upsertSettings.mutate(patch);
            }}
            formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
            parseInput={(v) => v.replace(/[^0-9.]/g, "")}
            type="number"
            className="text-sm"
            isEditable={isEditable && budgetSeeded}
          />
        </div>
      </div>
    </div>
  );
}
