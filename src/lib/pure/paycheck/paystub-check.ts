/**
 * "Check against your pay stub": one check's figures from a real stub (any subset) against
 * Ledgr's own taxable and FICA wages, withholding and net pay. It compares only: it doesn't
 * guess why two figures differ. Nothing is stored.
 */
import {
  PAYSTUB_TOLERANCE,
  PAYSTUB_WITHHOLDING_TOLERANCE as WITHHOLDING_TOLERANCE,
} from "@/lib/constants";
import {
  countPeriodsElapsed,
  type PayCalendar,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { bonusCheckNet } from "@/lib/pure/paycheck/year-totals";
import type { PaycheckResult } from "@/lib/pure/paycheck/paycheck.types";

/** What Ledgr figures for the check being compared. */
export type PaystubLedgrCheck = {
  gross: number;
  federalTaxableGross: number;
  /** This check's Social Security / Medicare wages (gross less Section 125
   *  and FICA-exempt payroll money). */
  ficaWages: number;
  federalWithholding: number;
  netPay: number;
  /** The year's pay has passed the Social Security wage base by this check. */
  ssStopped: boolean;
  /** Year-to-date Medicare wages are past the Additional Medicare
   *  withholding threshold by this check. */
  additionalMedicare: boolean;
  rates: { socialSecurity: number; medicare: number };
};

/** The year's FICA figures from the tax data (paycheck.computeSummary). */
export type FicaRates = {
  socialSecurity: number;
  medicare: number;
  socialSecurityWageBase: number;
  medicareWithholdingThreshold: number;
  /** Additional Medicare's rate, withheld above the threshold. */
  additionalMedicare: number;
};

export type PaystubFigures = Partial<{
  gross: number;
  federalTaxableWages: number;
  socialSecurityWages: number;
  medicareWages: number;
  socialSecurity: number;
  medicare: number;
  federalWithholding: number;
  netPay: number;
}>;

type PaystubFindingKey =
  | "gross"
  | "federalTaxableWages"
  | "socialSecurityWages"
  | "medicareWages"
  | "federalWithholding"
  | "netPay";

export type PaystubFinding = {
  key: PaystubFindingKey;
  label: string;
  /** What the stub says (null when skipped for lack of a figure). */
  stub: number | null;
  ledgr: number;
  status: "match" | "off" | "skipped";
  /** Why a skipped figure wasn't compared. */
  note?: string;
};

const LABELS: Record<PaystubFindingKey, string> = {
  gross: "Gross pay",
  federalTaxableWages: "Federal taxable wages",
  socialSecurityWages: "Social Security wages",
  medicareWages: "Medicare wages",
  federalWithholding: "Federal withholding",
  netPay: "Net pay",
};

function compare(
  key: PaystubFindingKey,
  stub: number | undefined,
  ledgr: number,
  tolerance: number,
): PaystubFinding | null {
  if (stub === undefined) return null;
  const status = Math.abs(stub - ledgr) <= tolerance ? "match" : "off";
  return { key, label: LABELS[key], stub, ledgr, status };
}

/** Wages from the stub: its wage box, else worked back from the tax. */
function stubWages(
  wages: number | undefined,
  tax: number | undefined,
  rate: number,
): { value: number; tolerance: number } | undefined {
  if (wages !== undefined)
    return { value: wages, tolerance: PAYSTUB_TOLERANCE };
  if (tax === undefined || rate <= 0) return undefined;
  // The tax is rounded to the cent, so the wages behind it are only known
  // to about half a cent ÷ rate.
  return {
    value: tax / rate,
    tolerance: PAYSTUB_TOLERANCE + 0.005 / rate,
  };
}

export function checkPaystub(
  ledgr: PaystubLedgrCheck,
  stub: PaystubFigures,
): {
  findings: PaystubFinding[];
  /** Over the figures compared; a skipped one decides nothing. */
  verdict: "matches" | "off" | "nothing_compared";
} {
  const findings: PaystubFinding[] = [];
  const push = (f: PaystubFinding | null) => f && findings.push(f);

  push(compare("gross", stub.gross, ledgr.gross, PAYSTUB_TOLERANCE));
  push(
    compare(
      "federalTaxableWages",
      stub.federalTaxableWages,
      ledgr.federalTaxableGross,
      PAYSTUB_TOLERANCE,
    ),
  );

  // Social Security / Medicare wages, against Ledgr's FICA wages.
  const ss = stubWages(
    stub.socialSecurityWages,
    stub.socialSecurity,
    ledgr.rates.socialSecurity,
  );
  if (ss) {
    if (ledgr.ssStopped)
      push({
        key: "socialSecurityWages",
        label: LABELS.socialSecurityWages,
        stub: ss.value,
        ledgr: ledgr.ficaWages,
        status: "skipped",
        note: "Social Security stops once the year's pay passes the wage base — not compared for this check.",
      });
    else
      push(
        compare("socialSecurityWages", ss.value, ledgr.ficaWages, ss.tolerance),
      );
  }

  if (stub.medicareWages === undefined && ledgr.additionalMedicare) {
    if (stub.medicare !== undefined)
      push({
        key: "medicareWages",
        label: LABELS.medicareWages,
        stub: null,
        ledgr: ledgr.ficaWages,
        status: "skipped",
        note: "Additional Medicare is withheld on this check, so the wages can't be worked back from the tax — enter the stub's Medicare wages instead.",
      });
  } else {
    const med = stubWages(
      stub.medicareWages,
      stub.medicare,
      ledgr.rates.medicare,
    );
    if (med)
      push(compare("medicareWages", med.value, ledgr.ficaWages, med.tolerance));
  }

  push(
    compare(
      "federalWithholding",
      stub.federalWithholding,
      ledgr.federalWithholding,
      WITHHOLDING_TOLERANCE,
    ),
  );
  push(compare("netPay", stub.netPay, ledgr.netPay, PAYSTUB_TOLERANCE));

  const compared = findings.filter((f) => f.status !== "skipped");
  return {
    findings,
    verdict:
      compared.length === 0
        ? "nothing_compared"
        : compared.every((f) => f.status === "match")
          ? "matches"
          : "off",
  };
}

/** Which check of its year a pay date is (1-based), on the calendar the year schedule uses.
 *  Today's date gives the latest check so far. */
export function paystubCheckNumber(
  payDate: Parameters<typeof countPeriodsElapsed>[0],
  payPeriod: string,
  calendar: PayCalendar,
  periodsPerYear: number,
): number {
  const n = countPeriodsElapsed(payDate, payPeriod, calendar);
  return Math.min(Math.max(n, 1), periodsPerYear);
}

/** Ledgr's figures for check `n` of the year, regular or the bonus check (supplemental rate).
 *  Wages and withholding match on every regular check; Social Security, Medicare (with
 *  Additional Medicare above the threshold) and net pay are the check's own. */
export function ledgrCheckFor(
  paycheck: PaycheckResult,
  rates: FicaRates,
  n: number,
  kind: "regular" | "bonus" = "regular",
): PaystubLedgrCheck {
  const period = paycheck.yearSchedule[n - 1];
  const bonus = paycheck.bonusEstimate;
  // This employer's Medicare wages this year: the regular checks paid
  // through this one, plus the bonus once it's paid.
  const regularYtd =
    Math.max(0, n - paycheck.periodsBeforeStart) * paycheck.ficaWages;
  const bonusPaid =
    kind === "bonus" ||
    (paycheck.bonusPeriod !== null && paycheck.bonusPeriod <= n);
  const medicareWagesYtd = regularYtd + (bonusPaid ? bonus.bonusFicaWages : 0);
  const base = {
    additionalMedicare: medicareWagesYtd > rates.medicareWithholdingThreshold,
    rates: { socialSecurity: rates.socialSecurity, medicare: rates.medicare },
  };
  if (kind === "bonus") {
    // The bonus check as the year schedule pays it (an undated one on the last check),
    // its SS room and Additional Medicare then; off it (dated before the job), the estimate.
    const row = paycheck.yearSchedule.find((p) => p.bonusGross > 0);
    const fica = row ? row.bonusFica : bonus.bonusFica;
    const withholding = row
      ? row.bonusWithholding
      : bonus.bonusFederalWithholding;
    // Social Security room left for the bonus: the wage base less this
    // employer's regular wages through its check.
    const regularThrough = row
      ? Math.max(0, row.periodNumber - paycheck.periodsBeforeStart) *
        paycheck.ficaWages
      : regularYtd;
    return {
      ...base,
      gross: bonus.bonusGross,
      federalTaxableGross: bonus.bonusFederalTaxable,
      ficaWages: bonus.bonusFicaWages,
      federalWithholding: withholding,
      netPay: bonusCheckNet({
        gross: bonus.bonusGross,
        federal: withholding,
        fica,
        contributions: bonus.bonusContributions,
      }),
      ssStopped:
        rates.socialSecurityWageBase - regularThrough <
        bonus.bonusFicaWages - 0.01,
    };
  }
  return {
    ...base,
    gross: paycheck.gross,
    federalTaxableGross: paycheck.federalTaxableGross,
    ficaWages: paycheck.ficaWages,
    federalWithholding: paycheck.federalWithholding,
    netPay: period?.netPay ?? paycheck.netPay,
    // Short of a full check's Social Security: the wage base is reached
    // (the check that crosses it included — its wage box is capped too).
    ssStopped: period
      ? period.ficaSS < paycheck.ficaWages * rates.socialSecurity - 0.01
      : false,
  };
}
