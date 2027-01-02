/**
 * Taxes in Retirement panel, a presentational leaf (props in, JSX out): the parent owns every
 * query, including the bracket `optimizer`.
 */
"use client";

import {
  parseReturnFilingStatus,
  PROJECTION_FILING_STATUSES,
} from "@/lib/config/filing-status";
import {
  BROKERAGE_GAINS_RATE_LABEL,
  BROKERAGE_GAINS_RATE_TIP,
  filingStatusLabel,
} from "@/lib/config/display-labels";
import { useId } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { MAX_TAX_MULTIPLIER } from "@/lib/constants";
import { finiteNumberOrNull } from "@/lib/utils/numbers";
import { HSA_DRAW_TREATMENT } from "@/lib/config/eligibility-labels";
import { RunBadge } from "../run-badge";
import { Button } from "@/components/ui/button";
import { InlineEdit } from "@/components/ui/inline-edit";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextAction } from "@/components/ui/text-action";
import { formatPercent } from "@/lib/utils/format";
import { taxTypeTextColor } from "@/lib/utils/colors";
import { getDefaultDecumulationOrder } from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import { WithdrawalOrderEditor } from "@/components/retirement/withdrawal-order-editor";
import type { RouterOutputs } from "@/lib/trpc";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";
import type { Settings, UpsertSettingsMutation, IsEditable } from "./types";
import { buildSettingsPatch } from "./settings-patch";
import { rothTargetOf } from "./helpers";
import { savedRoutingTip } from "@/lib/config/withdrawal-routing";
import { RoutingModeOptions } from "./routing-mode-options";
import { WithdrawalSplitsEditor } from "./withdrawal-splits";
import { CeilingOptions } from "./rate-options";
import { ceilingEffectTip } from "@/lib/config/display-labels/bracket-ceiling";
import { RothConversionsControl } from "./roth-conversions-control";

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  isEditable: IsEditable;
  /** Multi-year withdrawal-policy optimizer's response (its setup notes shown),
   *  undefined until it resolves: no recommendation is shown until a real,
   *  non-null `recommendedTarget` arrives. */
  optimizer?: RouterOutputs["projection"]["computeWithdrawalBracketOptimizer"];
};

export function TaxesSection({
  settings,
  upsertSettings,
  isEditable,
  optimizer,
}: Props) {
  const id = useId();
  const filingStatus = settings.filingStatus;
  const taxMultiplier = finiteNumberOrNull(settings.taxMultiplier);

  // Saved withdrawal order/splits; NULL falls back to config defaults (as
  // `buildDecumulationDefaults` does). Order swaps save at once; splits on Save.
  const persistedOrder =
    (settings.withdrawalOrder as AccountCategory[] | null) ??
    getDefaultDecumulationOrder();
  const routingMode = settings.withdrawalRoutingMode;
  const ceiling = rothTargetOf(settings.rothBracketTarget);

  // Shown beside the Bracket Ceiling whatever the toggles: it also sets routing
  // under bracket filling.
  const recommendedTarget = optimizer?.result?.recommendedTarget ?? null;
  const ownRateYears = (optimizer?.ownRateYears ?? [])
    .map(({ from, to }) => (from === to ? `${from}` : `${from}–${to}`))
    .join(", ");

  const applyRecommendedTarget = () => {
    if (recommendedTarget == null) return;
    const target = String(recommendedTarget);
    upsertSettings.mutate(
      buildSettingsPatch(settings, {
        rothBracketTarget: target,
        // Moved together as buildCandidateInput scores them, while conversions are on. Only a saved
        // rate above 0 moves: unset stays unset, 0 stays off, and a 0% target leaves the rate.
        ...(settings.enableRothConversions &&
        Number(settings.rothConversionTarget) > 0 &&
        recommendedTarget > 0
          ? { rothConversionTarget: target }
          : {}),
      }),
    );
  };

  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <SectionHeading>Taxes in Retirement</SectionHeading>
        <select
          aria-label="Filing status"
          className="text-caption text-faint hover:border-border focus:border-accent cursor-pointer rounded border border-transparent bg-transparent px-1 py-0.5 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          value={settings.filingStatusExplicit ?? ""}
          disabled={!isEditable}
          onChange={(e) => {
            const val = e.target.value || null;
            upsertSettings.mutate(
              buildSettingsPatch(settings, {
                filingStatus: parseReturnFilingStatus(val),
              }),
            );
          }}
        >
          {/* Shown as itself, so choosing Auto is a change. */}
          {settings.filingStatusExplicit !== null &&
            !parseReturnFilingStatus(settings.filingStatusExplicit) && (
              <option value={settings.filingStatusExplicit} disabled>
                Unknown ({settings.filingStatusExplicit})
              </option>
            )}
          <option value="">
            {/* null: none set for the household either, and after an "Auto" save until the refetch */}
            Auto ({filingStatus ? filingStatusLabel(filingStatus) : "Not set"})
          </option>
          {PROJECTION_FILING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {filingStatusLabel(s)}
            </option>
          ))}
        </select>
        <span className="text-caption text-faint">brackets</span>
        <HelpTip text="Tax filing status used for retirement tax estimates — affects federal brackets, LTCG rates, Medicare surcharge thresholds, and Social Security taxation. Change it here if your filing status will change in retirement. This year's return has its own filing status on the Taxes page; a qualifying surviving spouse's lasts two years, so retirement years file as Single. Ledgr doesn't model married filing separately." />
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      {/* Tax rates by account type — compact row */}
      <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex items-baseline gap-1.5">
          <span className="text-muted">Pre-Tax</span>
          <span className="font-medium text-blue-600">Varies</span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-muted">Roth</span>
          <span className={`font-medium ${taxTypeTextColor("taxFree")}`}>
            0%
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-muted">HSA</span>
          <span className={`font-medium ${taxTypeTextColor("taxFree")}`}>
            0% after 65
          </span>
          <HelpTip text={HSA_DRAW_TREATMENT} />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-muted">Brokerage</span>
          <span className="text-muted font-medium">
            {BROKERAGE_GAINS_RATE_LABEL}
          </span>
          <HelpTip text={BROKERAGE_GAINS_RATE_TIP} />
        </div>
      </div>
      {/* Tax controls */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm @md:grid-cols-2 @xl:grid-cols-3">
        <div>
          <span className="text-muted">
            Tax Multiplier
            <HelpTip
              text={`Scales the estimated tax bill, from 0 to ${MAX_TAX_MULTIPLIER}×. <1 = expect lower rates, >1 = expect higher. 1.0 uses today's brackets as-is.`}
            />
          </span>
          <div className="flex items-baseline gap-1.5 font-medium">
            <InlineEdit
              value={settings.taxMultiplier}
              onSave={(v) => {
                const parsed = parseFloat(v);
                if (!(parsed >= 0 && parsed <= MAX_TAX_MULTIPLIER)) return;
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    taxMultiplier: String(parsed),
                  }),
                );
              }}
              formatDisplay={() =>
                taxMultiplier === null ? "—" : `${taxMultiplier.toFixed(1)}×`
              }
              type="number"
              className="text-sm"
              isEditable={isEditable}
            />
            {taxMultiplier !== null && (
              <span className="text-caption text-faint">
                {taxMultiplier < 1
                  ? "lower rates expected"
                  : taxMultiplier > 1
                    ? "higher rates expected"
                    : "current rates"}
              </span>
            )}
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-ceiling`} className="text-muted">
            Bracket Ceiling
            <HelpTip text={ceilingEffectTip(settings)} />
          </label>
          <div className="font-medium">
            <select
              id={`${id}-ceiling`}
              value={String(ceiling)}
              onChange={(e) => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    rothBracketTarget: e.target.value,
                  }),
                );
              }}
              disabled={!isEditable}
              className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CeilingOptions
                saved={ceiling}
                incomeTops={optimizer?.incomeTops}
              />
            </select>
            <EngineWarnings
              warnings={optimizer?.notes ?? []}
              className="mt-1.5"
            />
            {recommendedTarget != null && (
              <div className="text-caption mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <span className="text-faint">
                  Currently recommended:{" "}
                  <span className="text-foreground font-medium">
                    {formatPercent(recommendedTarget)}
                  </span>
                </span>
                <HelpTip text="Searches your own real tax brackets for the target that leaves the most after-tax value in today's dollars. That value is spending in retirement plus the money left after tax at the end of the projection. That money is valued as if sold, so an heir's step-up in basis isn't counted. It first prefers targets that leave the least spending unmet. Recomputed from your current settings — not a one-time suggestion." />
                {isEditable && (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={applyRecommendedTarget}
                  >
                    Apply
                  </Button>
                )}
                {ownRateYears !== "" && (
                  <span className="text-micro text-faint w-full">
                    Changes by year keeps its own conversion rate in{" "}
                    {ownRateYears}, so your plan can differ from the one this
                    was worked out on.
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <RothConversionsControl
          settings={settings}
          upsertSettings={upsertSettings}
          isEditable={isEditable}
        />
        <div>
          <label htmlFor={`${id}-routing`} className="text-muted">
            Withdrawal Routing
            <HelpTip text={savedRoutingTip(settings.withdrawalRoutingMode)} />
          </label>
          <div className="font-medium">
            <select
              id={`${id}-routing`}
              value={settings.withdrawalRoutingMode}
              onChange={(e) => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    withdrawalRoutingMode: e.target.value,
                  }),
                );
              }}
              disabled={!isEditable}
              className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RoutingModeOptions stored={settings.withdrawalRoutingMode} />
            </select>
          </div>
        </div>
      </div>

      <div className="mt-3 border-t pt-3">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-muted text-xs font-medium tracking-wide uppercase">
            Withdrawal Order
          </span>
          <HelpTip text="The order your accounts are drawn in. Waterfall mode drains accounts in exactly this sequence; Bracket Filling uses the 401(k)/403(b)/IRA part of it to decide which Traditional account fills the bracket first. Required withdrawals are enforced regardless of order." />
        </div>
        <WithdrawalOrderEditor
          order={persistedOrder}
          onChange={(next) => {
            upsertSettings.mutate(
              buildSettingsPatch(settings, { withdrawalOrder: next }),
            );
          }}
          disabled={!isEditable}
        />
        {settings.savedRouting.order && isEditable && (
          <TextAction
            tone="muted"
            onClick={() =>
              upsertSettings.mutate(
                buildSettingsPatch(settings, { withdrawalOrder: null }),
              )
            }
            className="mt-1.5"
          >
            Reset to default order
          </TextAction>
        )}

        {/* Saved splits that can't be read stop the plan under any routing, so they show to be reset. */}
        {(routingMode === "percentage" ||
          (settings.savedRouting.splits && !settings.withdrawalSplits)) && (
          <WithdrawalSplitsEditor
            settings={settings}
            upsertSettings={upsertSettings}
            isEditable={isEditable}
          />
        )}
      </div>
    </div>
  );
}
