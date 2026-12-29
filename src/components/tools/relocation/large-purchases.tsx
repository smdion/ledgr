"use client";

/** Large purchases panel (KPI summary + list + add form) for the Relocation
 *  calculator. Stateless — all state flows via props.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { LARGE_PURCHASE_TIPS } from "@/lib/config/display-labels/relocation";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { rateNumberToStore } from "@/lib/utils/match-rate";
import {
  DEFAULT_LOAN_DOWN_PAYMENT_PERCENT,
  DEFAULT_LOAN_RATE,
  DEFAULT_LOAN_TERM_YEARS,
} from "@/lib/constants";
import type {
  LargePurchaseRow,
  RelocationEngineResult,
  RelocationResult,
} from "./types";
import {
  PurchaseBasicsFields,
  PurchaseCostFields,
  type PurchaseFormState,
} from "./large-purchase-fields";

export type { PurchaseFormState } from "./large-purchase-fields";

type Props = {
  /** null: the scenario is refused, so its purchases can be edited but have no figures. */
  result: RelocationResult | null;
  /** undefined = still loading; null = no projection. */
  engineResult: RelocationEngineResult | null | undefined;
  relocLargePurchases: LargePurchaseRow[];
  setRelocLargePurchases: React.Dispatch<
    React.SetStateAction<LargePurchaseRow[]>
  >;
  purchaseForm: PurchaseFormState;
  setPurchaseForm: React.Dispatch<React.SetStateAction<PurchaseFormState>>;
};

/** A typed percent as the rate a purchase keeps; the default if none is read. */
function typedRate(typed: string, defaultPercent: number): number {
  const percent = parseFloat(typed);
  return rateNumberToStore(Number.isFinite(percent) ? percent : defaultPercent);
}

/** Money out reads "−", a net gain "+"; with no projection, "—". */
const hitText = (hit: number | null) =>
  hit === null ? "—" : `${hit > 0 ? "−" : "+"}${formatCurrency(Math.abs(hit))}`;

/** The purchases' figures; none while the projection loads. With no projection there is no move to
 *  skip a purchase, so the cost is the calculator's, which counts every one. */
function purchaseFigures(
  { steadyStateMonthlyFromPurchases }: RelocationResult,
  engineResult: Props["engineResult"],
) {
  if (engineResult === undefined) return null;
  const monthly =
    engineResult?.purchaseMonthlyCost ?? steadyStateMonthlyFromPurchases;
  return {
    hit: hitText(engineResult?.purchaseHit ?? null),
    monthly: `+${formatCurrency(monthly)}/mo`,
    annual: `+${formatCurrency(monthly * 12)}/yr`,
  };
}

function PurchaseCard(props: {
  title: string;
  tip: string;
  figure: string | undefined;
  note?: string;
}) {
  return (
    <div className="rounded-lg bg-orange-50 p-3">
      <div className="text-muted text-xs uppercase">
        {props.title}
        <HelpTip text={props.tip} />
      </div>
      <div className="text-lg font-bold text-orange-700">
        {props.figure ?? <Skeleton className="h-7 w-24" />}
      </div>
      {props.note && <div className="text-faint text-xs">{props.note}</div>}
    </div>
  );
}

export function RelocationLargePurchases({
  result,
  engineResult,
  relocLargePurchases,
  setRelocLargePurchases,
  purchaseForm,
  setPurchaseForm,
}: Props) {
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const figures = result && purchaseFigures(result, engineResult);
  return (
    <>
      {result && relocLargePurchases.length > 0 && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <PurchaseCard
            title="Portfolio Hit from Purchases"
            tip={LARGE_PURCHASE_TIPS.portfolioHit}
            figure={figures?.hit}
          />
          <PurchaseCard
            title="Monthly Cost from Purchases"
            tip={LARGE_PURCHASE_TIPS.monthlyCost}
            figure={figures?.monthly}
          />
          <PurchaseCard
            title="Annual from Purchases"
            tip={LARGE_PURCHASE_TIPS.annualCost}
            figure={figures?.annual}
            note="added to relocation expenses"
          />
        </div>
      )}

      {/* Large purchases list + add form */}
      <div className="border-t pt-3">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-secondary text-sm font-medium">
            Large Purchases
            <HelpTip text={LARGE_PURCHASE_TIPS.largePurchases} />
          </h4>
          <button
            className="text-xs text-blue-600 hover:underline"
            onClick={() => setShowPurchaseForm(!showPurchaseForm)}
          >
            {showPurchaseForm ? "Cancel" : "+ Add Purchase"}
          </button>
        </div>

        {relocLargePurchases.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {relocLargePurchases.map((p) => {
              const isFinanced =
                p.downPaymentPercent !== undefined && p.downPaymentPercent < 1;
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-1 rounded bg-orange-50 px-2 py-1 text-xs text-orange-700"
                >
                  <span className="font-medium">{p.name}</span>
                  <span>
                    {formatCurrency(p.purchasePrice)} in {p.purchaseYear}
                  </span>
                  {isFinanced && (
                    <span className="text-orange-400">
                      ({formatPercent(p.downPaymentPercent ?? 0)} down,{" "}
                      {p.loanTermYears}-year @
                      {formatPercent(p.loanRate ?? 0, 1)})
                    </span>
                  )}
                  {(p.ongoingMonthlyCost ?? 0) > 0 && (
                    <span className="text-orange-400">
                      +{formatCurrency(p.ongoingMonthlyCost!)}/mo
                    </span>
                  )}
                  {(p.saleProceeds ?? 0) > 0 && (
                    <span className="text-green-600">
                      +{formatCurrency(p.saleProceeds!)} proceeds
                    </span>
                  )}
                  <button
                    className="ml-1 text-orange-400 hover:text-red-600"
                    onClick={() =>
                      setRelocLargePurchases((prev) =>
                        prev.filter((x) => x.id !== p.id),
                      )
                    }
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {showPurchaseForm && (
          <div className="bg-surface-sunken mb-2 space-y-2 rounded-lg p-3">
            <PurchaseBasicsFields
              purchaseForm={purchaseForm}
              setPurchaseForm={setPurchaseForm}
            />

            <PurchaseCostFields
              purchaseForm={purchaseForm}
              setPurchaseForm={setPurchaseForm}
            />

            <Button
              size="xs"
              onClick={() => {
                const price = parseFloat(purchaseForm.purchasePrice);
                const year = parseInt(purchaseForm.purchaseYear);
                if (
                  !purchaseForm.name ||
                  isNaN(price) ||
                  price <= 0 ||
                  isNaN(year)
                )
                  return;

                const purchase: LargePurchaseRow = {
                  id: crypto.randomUUID(),
                  name: purchaseForm.name,
                  purchasePrice: price,
                  purchaseYear: year,
                };

                if (purchaseForm.financed) {
                  const rawLoanTermYears = parseInt(
                    purchaseForm.loanTermYears,
                    10,
                  );
                  purchase.downPaymentPercent = typedRate(
                    purchaseForm.downPaymentPercent,
                    DEFAULT_LOAN_DOWN_PAYMENT_PERCENT,
                  );
                  purchase.loanRate = typedRate(
                    purchaseForm.loanRate,
                    DEFAULT_LOAN_RATE,
                  );
                  purchase.loanTermYears = Number.isFinite(rawLoanTermYears)
                    ? rawLoanTermYears
                    : DEFAULT_LOAN_TERM_YEARS;
                }

                const ongoing = parseFloat(purchaseForm.ongoingMonthlyCost);
                if (!isNaN(ongoing) && ongoing > 0)
                  purchase.ongoingMonthlyCost = ongoing;

                const proceeds = parseFloat(purchaseForm.saleProceeds);
                if (!isNaN(proceeds) && proceeds > 0)
                  purchase.saleProceeds = proceeds;

                setRelocLargePurchases((prev) =>
                  [...prev, purchase].sort(
                    (a, b) => a.purchaseYear - b.purchaseYear,
                  ),
                );
                setPurchaseForm({
                  name: "",
                  purchasePrice: "",
                  purchaseYear: String(year),
                  financed: false,
                  downPaymentPercent: String(DEFAULT_LOAN_DOWN_PAYMENT_PERCENT),
                  loanRate: String(DEFAULT_LOAN_RATE),
                  loanTermYears: String(DEFAULT_LOAN_TERM_YEARS),
                  ongoingMonthlyCost: "",
                  saleProceeds: "",
                });
                setShowPurchaseForm(false);
              }}
            >
              Add Purchase
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
