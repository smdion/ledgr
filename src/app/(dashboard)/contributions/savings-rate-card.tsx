import { Card } from "@/components/ui/card";
import { NO_PAY_YET } from "@/lib/config/display-labels/savings-rate-sentences";
import { formatCurrency, formatSavingsRate } from "@/lib/utils/format";

/** A person's own savings rate under their accounts, joint accounts left out; nothing without pay.
 *  `own` is missing until the summary and the rate agree on who is listed. */
export function PersonSavingsRate({
  own,
  pay,
  excludeMatch,
}: {
  own: { rate: number; noPayYet: boolean } | undefined;
  pay: number;
  excludeMatch: boolean;
}) {
  if (own?.noPayYet) return <>Savings rate: {NO_PAY_YET}</>;
  if (pay <= 0) return null;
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
  amount: number;
  pl: string;
  color: string;
  note?: string;
}) {
  return (
    <Card>
      <div className="flex flex-col gap-2 py-1">
        <span className="text-muted text-xs tracking-wide uppercase">
          {label}
        </span>
        <div className="text-3xl font-bold">
          {noPayYet ? NO_PAY_YET : formatSavingsRate(rate)}
        </div>
        <div className="text-muted text-sm">
          {formatCurrency(amount)}
          {pl}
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
