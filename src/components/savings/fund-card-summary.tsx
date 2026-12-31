import type { ReactNode } from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { formatCurrency } from "@/lib/utils/format";
import type { EfundCardFigures, GoalProjection, RawGoal } from "./types";
import type { SyncedFund } from "./goal-target-preview";
import { efundNeededLabel } from "@/lib/config/display-labels/savings";
import { SYNC_UNKNOWN_LABEL } from "@/lib/config/push-skip-labels";

export function FundApiSyncPanel({
  fund,
  rawGoal,
  serviceLabel,
}: {
  fund: SyncedFund;
  rawGoal: RawGoal;
  serviceLabel: string;
}) {
  // While the last sync loads, the block claims nothing.
  if (!rawGoal.isApiSyncEnabled || fund.state === "loading") return null;
  const figures = fund.state === "listed" ? fund.figures : null;
  const blue = "text-blue-300";
  const bold = `font-semibold ${blue}`;
  const rows: [string, number, string][] | null = figures && [
    [`↓ Balance from ${serviceLabel}`, figures.balance, bold],
    [`↑ Monthly goal pushed to ${serviceLabel}`, figures.budgeted, blue],
    [`Spent in ${serviceLabel}`, figures.activity, "text-blue-300/70"],
  ];
  return (
    <div className="mt-2 mb-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-blue-600">
          {rawGoal.apiCategoryName}
        </span>
        {fund.state !== "listed" && (
          <span className="text-amber-600">
            {SYNC_UNKNOWN_LABEL[fund.state]}
          </span>
        )}
      </div>
      {rows && (
        <div className="text-label space-y-0.5">
          {rows.map(([label, amount, tone]) => (
            <div key={label} className="flex items-center justify-between">
              <span className="text-blue-500/70">{label}</span>
              <span className={`tabular-nums ${tone}`}>
                {formatCurrency(amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FundSummaryRow({
  setCollapsed,
  collapsed,
  fundColor,
  projection,
  status,
  rawGoal,
  efundResult,
  savingsGoal,
  menuDropdown,
}: {
  setCollapsed: (c: boolean) => void;
  collapsed: boolean;
  fundColor: string;
  projection: GoalProjection;
  status: { label: string; color: string };
  rawGoal: RawGoal;
  efundResult: EfundCardFigures | null | undefined;
  savingsGoal: { current: number };
  menuDropdown: ReactNode;
}) {
  return (
    <>
      {/* ── Compact summary row (always visible) ── */}
      <div
        // On a phone the figures take a second line, so the name has the first.
        className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 select-none sm:flex-nowrap"
        onClick={() => setCollapsed(!collapsed)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setCollapsed(!collapsed);
        }}
      >
        {/* Chevron + color dot */}
        <span className="text-faint shrink-0">
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </span>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: fundColor }}
        />

        {/* Name — left zone, takes available space */}
        <span className="text-primary min-w-0 flex-1 truncate text-sm font-semibold">
          {projection.name}
        </span>

        <span aria-hidden="true" className="order-2 w-full sm:hidden" />

        {/* Status — fixed width column, colored text only */}
        <span
          className={`text-label order-2 flex-1 font-medium sm:order-none sm:w-[110px] sm:flex-none sm:text-right ${status.color}`}
        >
          {status.label}
        </span>

        {/* Balance — fixed width column; e-fund shows still-needed instead of raw balance */}
        <span className="text-primary order-2 shrink-0 text-right text-sm font-bold tabular-nums sm:order-none sm:w-[108px]">
          {rawGoal.isEmergencyFund && efundResult
            ? efundNeededLabel(efundResult.neededAfterRepay)
            : formatCurrency(savingsGoal.current)}
        </span>

        {/* Monthly — fixed width column, muted when $0 */}
        <span
          className={`order-2 shrink-0 text-right text-xs font-semibold tabular-nums sm:order-none sm:w-[80px] ${
            projection.monthlyAllocation > 0 ? "text-green-600" : "text-muted"
          }`}
        >
          {formatCurrency(projection.monthlyAllocation)}/mo
        </span>

        {/* Menu — fixed-width slot so all rows have identical right padding */}
        <div className="order-1 flex w-6 shrink-0 justify-center sm:order-none">
          {menuDropdown}
        </div>
      </div>
    </>
  );
}
