import { Card } from "@/components/ui/card";
import {
  isNotRecorded,
  SoFarMoney,
} from "@/components/contributions/so-far-money";
import { NO_PAY_YET } from "@/lib/config/display-labels/savings-rate-sentences";
import { NOT_RECORDED_LABEL } from "@/lib/config/display-labels/wealth";
import type { SoFarMarks } from "@/lib/pure/contributions/money-so-far";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { formatCurrency, formatSavingsRate } from "@/lib/utils/format";

/** A person's own savings rate under their accounts, joint accounts left out; nothing without pay.
 *  `own` is missing until the summary and the rate agree on who is listed. */
export function PersonSavingsRate({
  own,
  pay,
  excludeMatch,
  isUnknown,
}: {
  own: { rate: number; noPayYet: boolean } | undefined;
  pay: number;
  excludeMatch: boolean;
  /** None of their money so far is recorded, so its 0% would say they saved nothing. */
  isUnknown: boolean;
}) {
  if (own?.noPayYet) return <>Savings rate: {NO_PAY_YET}</>;
  if (pay <= 0) return null;
  if (isUnknown) return <>Savings rate: {NOT_RECORDED_LABEL}</>;
  return (
    <>
      Savings rate: {own ? formatSavingsRate(own.rate) : "—"} (
      {excludeMatch ? "w/o match" : "w/ match"})
    </>
  );
}

/** One of the household's savings rates with the dollars it counts. `noPayYet`: no check has been
 *  paid this year, so the card says so in the rate's place. */
export function SavingsRateCard({
  label,
  rate,
  rateAlt,
  altLabel,
  noPayYet,
  soFar,
  viewMode,
  amount,
  pl,
  color,
  note,
}: {
  label: string;
  rate: number;
  rateAlt: number;
  altLabel: string;
  noPayYet: boolean;
  /** What is known of the money so far that the dollars add up. */
  soFar: SoFarMarks;
  viewMode: ViewMode;
  amount: number;
  pl: string;
  color: string;
  note?: string;
}) {
  const isUnknown = isNotRecorded({ soFar }, viewMode);
  const shownRate = isUnknown ? NOT_RECORDED_LABEL : formatSavingsRate(rate);
  return (
    <Card>
      <div className="flex flex-col gap-2 py-1">
        <span className="text-muted text-xs tracking-wide uppercase">
          {label}
        </span>
        <div className="text-3xl font-bold">
          {noPayYet ? NO_PAY_YET : shownRate}
        </div>
        <div className="text-muted text-sm">
          <SoFarMoney card={{ soFar }} viewMode={viewMode}>
            {formatCurrency(amount)}
            {pl}
          </SoFarMoney>
          {rate !== rateAlt && (
            <span className="ml-2 text-xs">
              ({formatSavingsRate(rateAlt)} {altLabel})
            </span>
          )}
        </div>
        <div className="bg-surface-elevated h-1.5 overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full ${color}`}
            style={{ width: `${Math.min(100, rate * 100)}%` }}
          />
        </div>
        {note && <p className="text-faint text-xs">{note}</p>}
      </div>
    </Card>
  );
}
