import Link from "next/link";
import { Callout } from "@/components/ui/callout";
import { HelpTip } from "@/components/ui/help-tip";
import { PANEL_BOX } from "@/components/ui/panel-box";
import { SectionHeading } from "@/components/ui/section-heading";
import {
  DEFAULT_WITHDRAWAL_SPLITS,
  getAllCategories,
  getDefaultDecumulationOrder,
  getDisplayConfig,
  tradPreferenceEngineCategories,
  type AccountCategory,
} from "@/lib/config/account-types";
import { strategyBudgetUse, taxTypeLabel } from "@/lib/config/display-labels";
import {
  RETIREMENT_PROFILE_PLACE,
  profilesHref,
} from "@/lib/config/profile-tabs";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import {
  WITHDRAWAL_ROUTING_MODE_LABELS,
  runningRoutingMode,
} from "@/lib/config/withdrawal-routing";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { formatPercent } from "@/lib/utils/format";
import type { ProjectionState } from "../projection-table-types";

const orderLine = (categories: AccountCategory[]) =>
  categories.map((c) => getDisplayConfig(c).displayLabel).join(" → ");

/** The accounts the plan draws on, in the saved routing mode's own terms. */
function routingSummary(
  settings: NonNullable<ProjectionState["engineSettings"]>,
): string {
  const mode = runningRoutingMode(settings.withdrawalRoutingMode);
  const order = settings.withdrawalOrder ?? getDefaultDecumulationOrder();
  if (mode === "waterfall") return orderLine(order);
  if (mode === "percentage") {
    const splits = settings.withdrawalSplits ?? DEFAULT_WITHDRAWAL_SPLITS;
    return getAllCategories()
      .map(
        (c) =>
          // A stored splits record can be partial; the engine reads an account left out as 0%.
          `${getDisplayConfig(c).displayLabel} ${formatPercent(splits[c] ?? 0)}`,
      )
      .join(", ");
  }
  // Bracket Filling reads only the Traditional part of the order; it places the rest by cost.
  const traditional = tradPreferenceEngineCategories();
  return `${orderLine(order.filter((c) => traditional.includes(c)))} → ${taxTypeLabel("taxFree")}/Brokerage/HSA (cost-ranked)`;
}

/** The saved withdrawal routing the plan runs, with the way to change it. */
export function DecumulationPanel({
  state,
}: {
  state: Pick<
    ProjectionState,
    "engineSettings" | "isPersonFiltered" | "personFilterName"
  >;
}) {
  const { engineSettings, isPersonFiltered, personFilterName } = state;
  if (!engineSettings) return null;
  const strategy = runningStrategyConfig(engineSettings.withdrawalStrategy);
  const mode = runningRoutingMode(engineSettings.withdrawalRoutingMode);
  return (
    <div className={`${PANEL_BOX} space-y-3 print:hidden`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SectionHeading>
            {isPersonFiltered
              ? `Withdrawal Routing — ${personFilterName}`
              : "Withdrawal Routing"}
          </SectionHeading>
          <HelpTip text="Determines WHICH accounts fund your spending. The spending amount comes from your strategy, set on Profiles → Retirement." />
          <span className="text-caption text-faint">
            {WITHDRAWAL_ROUTING_MODE_LABELS[mode]} ·{" "}
            {routingSummary(engineSettings)}
          </span>
        </div>
        <Link
          href={profilesHref("retirement")}
          className="text-caption shrink-0 text-blue-600 hover:underline"
        >
          Change in {RETIREMENT_PROFILE_PLACE}
        </Link>
      </div>

      {!strategy.noSpendingRule && (
        <Callout tone="info">
          {strategyBudgetUse(
            strategy.label,
            retirementBudgetUse(strategy.spendingRule),
          )}
          . This section picks the accounts that pay.
        </Callout>
      )}
    </div>
  );
}
