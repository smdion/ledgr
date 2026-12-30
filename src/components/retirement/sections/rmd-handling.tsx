/**
 * Required Withdrawals panel: excess RMD reinvested (into a Retirement brokerage) or spent.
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
      </div>
    </div>
  );
}
