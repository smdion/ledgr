import { LIMIT_MISSING_LABEL } from "@/lib/config/display-labels/irs-limit-notes";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import {
  accountColor,
  accountMatchColor,
  accountTextColor,
} from "@/lib/utils/colors";

/** A joint account's money in one view: the household's share and the employer's. */
export function JointAccountBar({
  account,
  multiplier,
  suffix,
  valueLabel,
}: {
  account: {
    categoryKey: string;
    employerMatchLabel: string;
    hasDiscountBar: boolean;
    employeeContrib: number;
    employerMatch: number;
    limit: number | null;
  };
  multiplier: number;
  suffix: string;
  valueLabel: string;
}) {
  const { categoryKey, employerMatchLabel, employeeContrib, employerMatch } =
    account;
  const total = employeeContrib + employerMatch;
  const ownShare = `${safeDivide(employeeContrib, total, 0) * 100}%`;
  const money = (amount: number) =>
    `${formatCurrency(amount * multiplier)}${suffix}`;
  const isDiscount =
    account.hasDiscountBar && employerMatch > 0 && employeeContrib > 0;
  const textColor = accountTextColor(categoryKey);
  return (
    <div className="mt-1.5">
      <div className="bg-surface-strong relative h-2 w-full overflow-hidden rounded-full">
        <div
          className={`${accountColor(categoryKey)} absolute top-0 left-0 h-2 transition-all`}
          style={{ width: ownShare }}
          title={`${isDiscount ? "Your cost" : "You"}: ${money(employeeContrib)}`}
        />
        {employerMatch > 0 && (
          <div
            className={`${accountMatchColor(categoryKey)} absolute top-0 right-0 h-2 transition-all`}
            style={{ left: ownShare }}
            title={`${employerMatchLabel}: ${money(employerMatch)}`}
          />
        )}
      </div>
      <div className="text-caption mt-0.5 flex justify-between">
        {isDiscount ? (
          <span className={textColor}>
            {valueLabel}: {money(total)}
          </span>
        ) : (
          <span className="text-faint">
            {account.limit === null ? LIMIT_MISSING_LABEL : "No IRS limit"}
          </span>
        )}
        {employerMatch > 0 && (
          <span className={`${textColor} font-medium`}>
            +
            {isDiscount
              ? formatPercent(safeDivide(employerMatch, employeeContrib, 0))
              : money(employerMatch)}{" "}
            {employerMatchLabel}
          </span>
        )}
      </div>
    </div>
  );
}
