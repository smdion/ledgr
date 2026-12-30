/**
 * Taxes in Retirement panel, a presentational leaf (props in, JSX out): the parent owns every
 * query, including the bracket `optimizer`.
 */
"use client";

import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import {
  parseReturnFilingStatus,
  PROJECTION_FILING_STATUSES,
} from "@/lib/config/filing-status";
import {
  BROKERAGE_GAINS_RATE_LABEL,
  BROKERAGE_GAINS_RATE_TIP,
  filingStatusLabel,
} from "@/lib/config/display-labels";
import {
  BROKERAGE_FIRST_INCOME,
  BROKERAGE_FIRST_MAGI_NOTE,
} from "@/lib/config/withdrawal-order-labels";
import { useId } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { MAX_TAX_MULTIPLIER } from "@/lib/constants";
import { readTaxMultiplier } from "@/lib/pure/tax/tax-multiplier";
import { HSA_DRAW_TREATMENT } from "@/lib/config/eligibility-labels";
import { RunBadge } from "../run-badge";
import { InlineEdit } from "@/components/ui/inline-edit";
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
import { RothControls } from "./roth-controls";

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
  const asRead = readTaxMultiplier(settings.taxMultiplier);

  // Saved withdrawal order/splits; NULL falls back to config defaults (as
  // `buildDecumulationDefaults` does). Order swaps save at once; splits on Save.
  const persistedOrder =
    (settings.withdrawalOrder as AccountCategory[] | null) ??
    getDefaultDecumulationOrder();
  const routingMode = settings.withdrawalRoutingMode;
  const ceiling = rothTargetOf(settings.rothBracketTarget);

  // Shown beside the Bracket Ceiling whatever the toggles: it also sets routing
  // under bracket filling. An unset smoothing ceiling follows it, so none is saved.
  const recommendedTarget = optimizer?.result?.recommendedTarget ?? null;
  const ownRateYears = (optimizer?.ownRateYears ?? [])
    .map(({ from, to }) => (from === to ? `${from}` : `${from}–${to}`))
    .join(", ");
  const willChangeSmoothingCeiling =
    recommendedTarget != null &&
    settings.rmdSmoothingEnabled &&
    settings.rmdSmoothingMaxBracketTarget != null;

  const applyRecommendedTarget = () => {
    if (recommendedTarget == null) return;
    const target = String(recommendedTarget);
    upsertSettings.mutate(
      buildSettingsPatch(settings, {
        rothBracketTarget: target,
        // Moved together as buildCandidateInput scores them, each on its own toggle. Only a saved
        // rate above 0 moves: unset stays unset, 0 stays off, and a 0% target leaves the rate.
        ...(settings.enableRothConversions &&
        Number(settings.rothConversionTarget) > 0 &&
        recommendedTarget > 0
          ? { rothConversionTarget: target }
          : {}),
        ...(willChangeSmoothingCeiling
          ? { rmdSmoothingMaxBracketTarget: target }
          : {}),
      }),
    );
  };

  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Taxes in Retirement
        </h4>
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
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm @xl:grid-cols-3">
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
                asRead.value === null ? "—" : `${asRead.value.toFixed(1)}×`
              }
              type="number"
              className="text-sm"
              isEditable={isEditable}
            />
            <span className="text-caption text-faint">
              {(asRead.value ?? asRead.multiplier) < 1
                ? "lower rates expected"
                : (asRead.value ?? asRead.multiplier) > 1
                  ? "higher rates expected"
                  : "current rates"}
              {asRead.notes.length > 0 && `, read as ${asRead.multiplier}×`}
            </span>
          </div>
        </div>
        <div>
          <span className="text-muted">
            Gross-Up
            <HelpTip text="ON: withdraw extra so after-tax covers expenses. OFF: taxes reduce spendable income." />
          </span>
          <div className="font-medium">
            <button
              onClick={() => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    grossUpForTaxes: !settings.grossUpForTaxes,
                  }),
                );
              }}
              disabled={!isEditable}
              className={`rounded px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                settings.grossUpForTaxes
                  ? "bg-green-100 text-green-700"
                  : "bg-surface-elevated text-muted"
              }`}
            >
              {settings.grossUpForTaxes ? "On" : "Off"}
            </button>
          </div>
          {withdrawalSized(settings) && (
            <span className="text-caption text-faint">
              {runningStrategyConfig(settings.withdrawalStrategy).spendingRule
                .budgetUntil
                ? "From the required withdrawal age, no effect: "
                : "No effect with this strategy: "}
              it sets the withdrawal itself, tax comes out of it, and Social
              Security comes on top.
            </span>
          )}
        </div>
        <div>
          <label htmlFor={`${id}-ceiling`} className="text-muted">
            Bracket Ceiling
            <HelpTip text={ceilingEffectTip(settings, ceiling)} />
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
            <EngineWarnings warnings={optimizer?.notes ?? []} />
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
                  <button
                    onClick={applyRecommendedTarget}
                    className="text-caption bg-accent/10 text-accent hover:bg-accent/20 rounded px-1.5 py-0.5"
                  >
                    Apply
                  </button>
                )}
                {willChangeSmoothingCeiling && (
                  <span className="text-micro text-faint w-full">
                    Will also update your Required Withdrawal Smoothing ceiling
                    (below) to {formatPercent(recommendedTarget)}.
                  </span>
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
        <RothControls
          settings={settings}
          upsertSettings={upsertSettings}
          isEditable={isEditable}
        />
        <div>
          <label htmlFor={`${id}-order`} className="text-muted">
            Discretionary Withdrawal Order
            <HelpTip
              text={`Beyond your Traditional bracket target, which free source drains first: Roth basis (default) or brokerage's 0%-capital-gains room. ${BROKERAGE_FIRST_INCOME} So brokerage-first can raise the Medicare surcharge the projection charges from 65, whether the surcharge's conversion limit is on or off. With the limit on, it leaves less room for Roth conversions below the next cliff. Before 65 it can cost you an ACA subsidy, which Ledgr doesn't price.`}
            />
          </label>
          <div className="font-medium">
            <select
              id={`${id}-order`}
              value={settings.discretionaryWithdrawalOrder}
              onChange={(e) => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    discretionaryWithdrawalOrder: e.target.value,
                  }),
                );
              }}
              disabled={!isEditable}
              className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="roth_first">Roth basis first (default)</option>
              <option value="brokerage_first">Brokerage 0% room first</option>
            </select>
            {settings.discretionaryWithdrawalOrder === "brokerage_first" && (
              <div className="text-caption mt-1.5 text-amber-800">
                {BROKERAGE_FIRST_MAGI_NOTE}
              </div>
            )}
          </div>
        </div>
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

      {/* Saved withdrawal order / splits: the household default the Retirement page's Configure overrides per session. */}
      <div className="mt-3 border-t pt-3">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-muted text-xs font-medium tracking-wide uppercase">
            Withdrawal Order
          </span>
          <HelpTip text="Your saved default account draw order. Waterfall mode drains accounts in exactly this sequence while the Roth Bracket Overlay is off; Bracket Filling uses the 401k/403b/IRA part of it to decide which Traditional account fills the bracket first. Required withdrawals are enforced regardless of order. The Retirement page's Configure toggle can change this for one session without changing what's saved here." />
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
        {settings.withdrawalOrder != null && isEditable && (
          <button
            type="button"
            onClick={() =>
              upsertSettings.mutate(
                buildSettingsPatch(settings, { withdrawalOrder: null }),
              )
            }
            className="text-caption text-faint hover:text-secondary mt-1.5 underline"
          >
            Reset to default order
          </button>
        )}

        {routingMode === "percentage" && (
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

/** The active strategy sizes the portfolio withdrawal with Social Security
 *  on top (its "comes out of this amount" switch off) — nothing is grossed
 *  up then. */
function withdrawalSized(settings: Settings): boolean {
  const meta = runningStrategyConfig(settings.withdrawalStrategy);
  const field = meta.paramFields.find((f) => f.key === "ssInAmount");
  if (!field) return false;
  const stored = (settings as Record<string, unknown>)[field.column];
  return stored == null ? field.default !== true : stored !== true;
}
