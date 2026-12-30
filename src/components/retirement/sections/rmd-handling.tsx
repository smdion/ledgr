/**
 * Required Withdrawals panel: excess RMD reinvested (into a Retirement brokerage) or spent, and RMD
 * smoothing (pre-RMD-age Roth conversions). With no ceiling of its own saved, smoothing follows
 * the Bracket Ceiling.
 */
"use client";

import { useId } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { trpc } from "@/lib/trpc";
import { accountDisplayName } from "@/lib/utils/format";
import {
  isRetirementParent,
  tracksCostBasis,
} from "@/lib/config/account-types";
import { PROJECTED_RETIREMENT_BROKERAGE_LABEL } from "@/lib/config/display-labels/retirement-projection";
import { RunBadge } from "../run-badge";
import type { Settings, UpsertSettingsMutation, IsEditable } from "./types";
import { buildSettingsPatch } from "./settings-patch";
import { rothTargetOf } from "./helpers";
import { SmoothingCeilingOptions, savedRateValue } from "./rate-options";

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  isEditable: IsEditable;
};

export function RmdHandlingSection({
  settings,
  upsertSettings,
  isEditable,
}: Props) {
  const id = useId();
  const rmdExcessHandling = settings.rmdExcessHandling;
  const rmdExcessTarget = settings.rmdExcessTargetPerformanceAccountId ?? null;
  // Unspent RMD money is retirement money: only active Retirement
  // brokerages can receive it.
  const { data: perfAccounts } =
    trpc.performance.performanceAccounts.list.useQuery();
  const retirementBrokerages = (perfAccounts ?? []).filter(
    (p) =>
      p.isActive &&
      tracksCostBasis(p.accountType) &&
      isRetirementParent(p.parentCategory),
  );
  const rmdSmoothingEnabled = settings.rmdSmoothingEnabled;
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Required Withdrawals (RMD)
        </h4>
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm @lg:grid-cols-2">
        <div>
          <label htmlFor={`${id}-excess`} className="text-muted">
            Excess required withdrawal money
            <HelpTip
              text={
                "The IRS forces required withdrawals out of Traditional accounts " +
                "regardless of what your withdrawal strategy actually needs. When one " +
                "exceeds your stated spending need, this " +
                "controls what happens to the leftover: reinvest it into a taxable brokerage " +
                "account (the realistic default — the money stays yours, just taxable now), " +
                "or model it as spent (net worth ends up lower, on purpose). Social Security " +
                "above your spending and its tax is always reinvested, whichever you pick."
              }
            />
          </label>
          <div className="font-medium">
            <select
              id={`${id}-excess`}
              value={rmdExcessHandling}
              onChange={(e) => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    rmdExcessHandling: e.target.value,
                  }),
                );
              }}
              disabled={!isEditable}
              className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="reinvest">Reinvest into brokerage</option>
              <option value="spend">Spend it</option>
            </select>
          </div>
        </div>
        <div>
          <span className="text-muted">
            Reinvested into
            <HelpTip
              text={
                "Which retirement brokerage receives reinvested required withdrawal money and Social Security " +
                "above your spending. It stays retirement money, so it never goes to a Portfolio " +
                "account. By default it's spread across your Retirement " +
                "brokerages by balance."
              }
            />
          </span>
          <div className="font-medium">
            {retirementBrokerages.length === 0 ? (
              <span className="text-faint text-xs">
                No Retirement brokerage — the projection adds &ldquo;
                {PROJECTED_RETIREMENT_BROKERAGE_LABEL}&rdquo; for it.
              </span>
            ) : (
              <select
                value={rmdExcessTarget ?? ""}
                aria-label="Reinvested required withdrawal and Social Security money goes to"
                onChange={(e) => {
                  upsertSettings.mutate(
                    buildSettingsPatch(settings, {
                      rmdExcessTargetPerformanceAccountId: e.target.value
                        ? Number(e.target.value)
                        : null,
                    }),
                  );
                }}
                disabled={!isEditable}
                className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Spread across Retirement brokerages</option>
                {retirementBrokerages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {accountDisplayName(p)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div>
          <span className="text-muted">
            Required Withdrawal Smoothing
            <HelpTip
              text={
                "Convert Traditional to Roth in the years before required withdrawals begin, so " +
                "later ones are nearer what you need. It converts up to the limit you pick " +
                "here. With Roth Conversions on, it never lowers what they convert. " +
                "“Same as Bracket Ceiling” follows that setting. If Roth " +
                "Conversions already fills that bracket, smoothing " +
                "adds nothing until you pick a higher limit. A saved conversion rate " +
                "of 0 stops smoothing. Requires individual account tracking."
              }
            />
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    rmdSmoothingEnabled: !rmdSmoothingEnabled,
                  }),
                );
              }}
              disabled={!isEditable}
              className={`rounded px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                rmdSmoothingEnabled
                  ? "bg-green-100 text-green-700"
                  : "bg-surface-elevated text-muted"
              }`}
            >
              {rmdSmoothingEnabled ? "On" : "Off"}
            </button>
            {rmdSmoothingEnabled && (
              <select
                aria-label="Required withdrawal smoothing bracket ceiling"
                value={savedRateValue(settings.rmdSmoothingMaxBracketTarget)}
                onChange={(e) => {
                  upsertSettings.mutate(
                    buildSettingsPatch(settings, {
                      rmdSmoothingMaxBracketTarget: e.target.value || null,
                    }),
                  );
                }}
                disabled={!isEditable}
                className="min-w-0 rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                <SmoothingCeilingOptions
                  saved={settings.rmdSmoothingMaxBracketTarget}
                  ceiling={rothTargetOf(settings.rothBracketTarget)}
                />
              </select>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
