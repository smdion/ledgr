"use client";

import { useMemo, useState } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import {
  PAYCHECK_TIPS,
  PAYSTUB_STATUS_LABELS,
} from "@/lib/config/display-labels/pay-help";
import { useToday } from "@/lib/hooks/use-today";
import { formatCurrency } from "@/lib/utils/format";
import { payCalendarDay, payCalendarDayOf } from "@/lib/utils/date";
import {
  checkPaystub,
  ledgrCheckFor,
  paystubCheckNumber,
  type FicaRates,
  type PaystubFigures,
  type PaystubFinding,
} from "@/lib/pure/paycheck/paystub-check";
import type { PayCalendar } from "@/lib/pure/paycheck/pay-periods-in-year";
import { FormInput } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type { PaycheckResult } from "./types";

const FIELDS: { key: keyof PaystubFigures; label: string; hint?: string }[] = [
  { key: "gross", label: "Gross pay" },
  {
    key: "federalTaxableWages",
    label: "Federal taxable wages",
    hint: "Often “Fed taxable” or “FWT wages”",
  },
  { key: "federalWithholding", label: "Federal income tax withheld" },
  { key: "socialSecurityWages", label: "Social Security wages" },
  { key: "socialSecurity", label: "Social Security tax" },
  { key: "medicareWages", label: "Medicare wages" },
  { key: "medicare", label: "Medicare tax" },
  { key: "netPay", label: "Net pay" },
];

const STATUS_STYLE: Record<PaystubFinding["status"], string> = {
  match: STATUS_COLORS.green.text,
  off: STATUS_COLORS.amber.text,
  skipped: "text-faint",
};

const CHECK_KINDS = [
  { value: "regular", label: "Regular check" },
  { value: "bonus", label: "Bonus check" },
] as const;

/**
 * "Check against a pay stub": enter any of a real stub's figures (regular or bonus check) and
 * see where Ledgr's paycheck differs. Nothing is saved.
 */
export function PaystubCheck({
  paycheck,
  rates,
  payPeriod,
  payCalendar,
}: {
  paycheck: PaycheckResult;
  rates: FicaRates;
  payPeriod: string;
  /** The calendar the year schedule is counted on. */
  payCalendar: PayCalendar;
}) {
  const [open, setOpen] = useState(false);
  const [payDate, setPayDate] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const hasBonus = paycheck.bonusEstimate.bonusGross > 0;
  const [chosenKind, setKind] = useState<"regular" | "bonus">("regular");
  const kind = hasBonus ? chosenKind : "regular";

  const today = useToday();
  const taxYear = today.getFullYear();
  const date = payDate ? payCalendarDayOf(payDate) : null;
  // Ledgr figures this year's checks: its rates and wage base are this year's.
  const otherYear = date !== null && date.getUTCFullYear() !== taxYear;
  const n = paystubCheckNumber(
    date ?? payCalendarDay(today),
    payPeriod,
    payCalendar,
    paycheck.periodsPerYear,
  );
  const isBonusCheck = paycheck.bonusPeriod === n;
  const result = useMemo(() => {
    if (otherYear)
      return { findings: [], verdict: "nothing_compared" as const };
    const stub: PaystubFigures = {};
    for (const f of FIELDS) {
      const v = values[f.key];
      if (v !== undefined && v.trim() !== "" && Number.isFinite(Number(v)))
        stub[f.key] = Number(v);
    }
    return checkPaystub(ledgrCheckFor(paycheck, rates, n, kind), stub);
  }, [values, paycheck, rates, n, otherYear, kind]);

  return (
    <div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="-ml-3"
        icon={
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="currentColor"
            className={`text-faint h-3 w-3 transition-transform ${open ? "rotate-90" : ""}`}
          >
            <path d="M5 3l7 5-7 5z" />
          </svg>
        }
      >
        Check against a pay stub
      </Button>
      {open && (
        <div className="mt-3 space-y-4">
          <div className="bg-surface-sunken border-subtle space-y-3 rounded-lg border p-4 text-sm">
            <p className="text-caption text-faint">
              Type the figures from one check — any you have. Nothing is saved.
            </p>
            {hasBonus && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-secondary">Which check</span>
                <SegmentedControl
                  look="tray-md"
                  ariaLabel="Which check"
                  value={kind}
                  options={CHECK_KINDS}
                  onChange={setKind}
                />
                <span className="text-caption text-faint">
                  A bonus paid on its own check, at the flat supplemental rate
                  (the mandatory top rate on the part over $1,000,000).
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              <label className="col-span-2 block sm:col-span-1">
                <span className="text-secondary block">Pay date</span>
                <FormInput
                  type="date"
                  aria-label="Stub pay date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="mt-1"
                />
                <span className="text-caption text-faint block">
                  {otherYear
                    ? "Not this year"
                    : `Check ${n} of ${paycheck.periodsPerYear}${payDate ? "" : " (latest so far)"}`}
                </span>
              </label>
              {FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="text-secondary block">{f.label}</span>
                  <FormInput
                    type="number"
                    step="0.01"
                    min="0"
                    aria-label={`Stub ${f.label}`}
                    value={values[f.key] ?? ""}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [f.key]: e.target.value }))
                    }
                    placeholder="—"
                    className="mt-1 text-right tabular-nums"
                  />
                  {f.hint && (
                    <span className="text-caption text-faint block">
                      {f.hint}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-2 text-sm">
            {isBonusCheck && kind === "regular" && (
              <Callout tone="warn">
                Your bonus is paid on this date. If this stub is the bonus
                check, choose Bonus check above.
              </Callout>
            )}
            {otherYear && (
              <Callout tone="warn">
                Ledgr figures {taxYear}&apos;s checks — enter a stub from{" "}
                {taxYear}.
              </Callout>
            )}
            {result.findings.length === 0 ? (
              <p className="text-faint">
                Enter a figure from your stub to compare.
                <HelpTip text={PAYCHECK_TIPS.stubCheck} />
              </p>
            ) : (
              <>
                {result.verdict === "matches" && (
                  <p className={`font-medium ${STATUS_COLORS.green.text}`}>
                    Matches your stub.
                  </p>
                )}
                {result.verdict === "nothing_compared" && (
                  <p className="text-muted font-medium">Nothing to compare.</p>
                )}
                <ul className="space-y-2">
                  {result.findings.map((f) => (
                    <li key={f.key}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-secondary">{f.label}</span>
                        <span
                          className={`text-caption font-medium ${STATUS_STYLE[f.status]}`}
                        >
                          {PAYSTUB_STATUS_LABELS[f.status]}
                        </span>
                      </div>
                      <div className="text-caption text-faint tabular-nums">
                        Stub {f.stub === null ? "—" : formatCurrency(f.stub)} ·
                        Ledgr {formatCurrency(f.ledgr)}
                      </div>
                      {f.note && (
                        <p className="text-caption text-muted mt-0.5">
                          {f.note}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
