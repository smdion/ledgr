/** Spending raise row: the raise grows every strategy's budget line. */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import {
  RAISE_WORDS,
  spendingRaiseHelp,
} from "@/lib/config/display-labels/retirement-projection";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import type { Settings, IsEditable, UpsertSettingsMutation } from "./types";
import { RaiseControl } from "./raise-control";

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  isEditable: IsEditable;
};

export function SpendingRaiseSection({
  settings,
  upsertSettings,
  isEditable,
}: Props) {
  const meta = runningStrategyConfig(settings.withdrawalStrategy);
  return (
    <div className="mt-2 text-sm">
      <span className="text-muted">
        {RAISE_WORDS.spending}
        <HelpTip
          text={spendingRaiseHelp(
            Number(settings.annualInflation),
            meta.label,
            retirementBudgetUse(meta.spendingRule),
          )}
        />
      </span>
      <div className="font-medium">
        <RaiseControl
          settings={settings}
          upsertSettings={upsertSettings}
          editable={isEditable}
          className="text-sm"
        />
      </div>
    </div>
  );
}
