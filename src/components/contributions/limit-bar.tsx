import type { ComponentProps, ReactNode } from "react";
import { LIMIT_MISSING_LABEL } from "@/lib/config/display-labels/irs-limit-notes";
import { OVER_LIMIT_THRESHOLD } from "@/lib/constants";
import type { AccountViewMetrics } from "@/lib/pure/contributions/view-metrics";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { FundingBar } from "../paycheck/funding-bar";

/** How full an account type's IRS limit is: the bar, its share and what is left. With no limit in
 *  the year's tax data (null), it says so in their place. */
export function LimitBar({
  limit,
  view,
  mult,
  overBadge,
  className,
  ...bar
}: {
  limit: number | null;
  view: AccountViewMetrics;
  /** The shown period's share of a year, for the money left. */
  mult: number;
  /** Beside the limit when the contributions are over it. */
  overBadge: ReactNode;
  className: string;
} & Omit<ComponentProps<typeof FundingBar>, "pct" | "matchPercent">) {
  if (limit === null)
    return (
      <p className={`${className} text-amber-600`}>{LIMIT_MISSING_LABEL}</p>
    );
  const { fundingPct, fundingMissing, employerMatch } = view;
  const tone =
    fundingPct > OVER_LIMIT_THRESHOLD
      ? "font-medium text-red-600"
      : fundingPct >= 1
        ? "font-medium text-green-600"
        : "text-muted";
  return (
    <>
      <FundingBar
        pct={fundingPct}
        matchPercent={
          limit > 0 && employerMatch > 0 ? employerMatch / limit : undefined
        }
        {...bar}
      />
      <div className={`mt-0.5 flex justify-between ${className}`}>
        <span className={tone}>
          {formatPercent(fundingPct)} of {formatCurrency(limit)}
          {overBadge}
        </span>
        {fundingMissing > 0 && (
          <span className="text-red-500">
            -{formatCurrency(fundingMissing * mult)}
          </span>
        )}
      </div>
    </>
  );
}
