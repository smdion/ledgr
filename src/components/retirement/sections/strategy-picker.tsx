/**
 * The withdrawal strategy pickers: the Retirement budget and strategy
 * section's and the Profile settings band's chip. A stored key naming no
 * current strategy shows as "Unknown (key)" with a note naming it.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import {
  getAllStrategyKeys,
  getStrategyMeta,
} from "@/lib/config/withdrawal-strategies";
import { STRATEGY_LASTING_NOTE } from "@/lib/config/display-labels";
import { storedStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { runningStrategyName } from "@/lib/config/withdrawal-strategy-names";
import { PROFILE_PANEL_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { recommendWithdrawalStrategy } from "@/lib/pure/retirement/withdrawal-strategy-recommendation";
import type { Settings, UpsertSettingsMutation, IsEditable } from "./types";
import { buildSettingsPatch } from "./settings-patch";
import { SettingChip, chipSelectCls } from "@/components/ui/setting-chip";
import { STATUS_COLORS } from "@/lib/utils/colors";

/** A restored backup can carry a strategy key Ledgr doesn't have. */
function UnknownStrategyNote({ storedKey }: { storedKey: string }) {
  return (
    <span className={`text-caption ${STATUS_COLORS.amber.text}`}>
      Your saved strategy (<code>{storedKey}</code>) isn&apos;t one Ledgr has
      now, so the plan runs {runningStrategyName(storedKey).label}. Pick one.
    </span>
  );
}

/** A saved key no current strategy has, shown as itself (as the routing
 *  select does), so the picker never shows another strategy as saved. */
function UnknownStrategyOption({ stored }: { stored: string }) {
  if (storedStrategyConfig(stored)) return null;
  return (
    <option value={stored} disabled>
      Unknown ({stored})
    </option>
  );
}

/** Saves the picked strategy through the settings upsert. */
function saveStrategy(
  upsertSettings: UpsertSettingsMutation,
  settings: Settings,
  picked: string,
) {
  const key = getAllStrategyKeys().find((k) => k === picked);
  if (key)
    upsertSettings.mutate(
      buildSettingsPatch(settings, { withdrawalStrategy: key }),
    );
}

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  /** The accumulation phase reads a budget profile. */
  hasBudgetLink: boolean;
  isEditable: IsEditable;
};

export function StrategyPickerSection({
  settings,
  upsertSettings,
  hasBudgetLink,
  isEditable,
}: Props) {
  const strategyMeta = storedStrategyConfig(settings.withdrawalStrategy);
  const rec = recommendWithdrawalStrategy({
    retirementHorizonYears: settings.endAge - settings.retirementAge,
    hasBudgetLink,
    hasSocialSecurity: Number(settings.socialSecurityMonthly) > 0,
    mostlyTaxAdvantaged: false,
  });
  return (
    <div className="grid grid-cols-1 gap-y-1 text-sm">
      <div>
        <span className="text-muted">
          Strategy
          <HelpTip
            text={`How annual spending is determined during retirement. ${getStrategyMeta("fixed").label}: perfectly predictable income that never changes based on market performance. The others decide each year by their own rule — some adjust after market moves, Spending Decline steps down on a schedule — so your income varies year to year. ${STRATEGY_LASTING_NOTE} For every strategy, 'vs budget' compares spending with your Retirement budget. See Full Methodology for detailed guidance on when to use each strategy.`}
          />
        </span>
        <div className="font-medium">
          <select
            aria-label="Strategy"
            value={settings.withdrawalStrategy}
            onChange={(e) => {
              saveStrategy(upsertSettings, settings, e.target.value);
            }}
            disabled={!isEditable}
            className="w-full rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UnknownStrategyOption stored={settings.withdrawalStrategy} />
            {getAllStrategyKeys().map((key) => {
              const isRecommended = key === rec.strategy;
              return (
                <option key={key} value={key}>
                  {isRecommended ? "★ " : ""}
                  {getStrategyMeta(key).label}
                  {isRecommended ? " — Recommended" : ""}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      <div>
        {strategyMeta ? (
          <span className="text-muted text-caption">
            {strategyMeta.description}
          </span>
        ) : (
          <UnknownStrategyNote storedKey={settings.withdrawalStrategy} />
        )}
      </div>
    </div>
  );
}

/** The Profile settings band's strategy chip: a select while editable, else the
 *  strategy's label. */
export function StrategyChip({
  settings,
  upsertSettings,
  editable,
}: {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  editable: boolean;
}) {
  const strategyMeta = storedStrategyConfig(settings.withdrawalStrategy);
  return (
    <SettingChip label="Strategy" tip={PROFILE_PANEL_LABELS.tips.strategy}>
      {editable ? (
        <select
          aria-label="Strategy"
          value={settings.withdrawalStrategy}
          onChange={(e) =>
            saveStrategy(upsertSettings, settings, e.target.value)
          }
          className={chipSelectCls}
        >
          <UnknownStrategyOption stored={settings.withdrawalStrategy} />
          {getAllStrategyKeys().map((key) => (
            <option key={key} value={key}>
              {getStrategyMeta(key).label}
            </option>
          ))}
        </select>
      ) : (
        strategyMeta && <span>{strategyMeta.label}</span>
      )}
      {!strategyMeta && (
        <UnknownStrategyNote storedKey={settings.withdrawalStrategy} />
      )}
    </SettingChip>
  );
}
