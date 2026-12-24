"use client";

/** Closing a year, step 3: cash, home and debts, which can be corrected for that year, and income. */

import type { ReactNode } from "react";
import type { RouterOutputs } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { WarningBox } from "@/components/ui/warning-lines";
import { FormField, FormInput } from "@/components/forms";
import { formatCurrency } from "@/lib/utils/format";
import {
  cashSourceNote,
  FIGURE_NOTES,
  figuresIntro,
  incomeLabel,
  incomeNote,
  missingLinkedWarnings,
} from "@/lib/config/close-year-words";

type ClosingFigures = RouterOutputs["performance"]["getYearCloseFigures"];
const LABELS = {
  cash: "Cash",
  houseValue: "Home value",
  otherLiabilities: "Other debts",
  grossIncome: "Household gross income",
} as const;
type FieldKey = keyof typeof LABELS;
/** The four boxes as text: what was typed, else what Ledgr has. */
export type TypedFigures = Record<FieldKey, string>;

export const typedFrom = (found: ClosingFigures): TypedFigures => ({
  cash: found.cash.toFixed(2),
  houseValue: found.houseValue.toFixed(2),
  otherLiabilities: found.otherLiabilities.toFixed(2),
  grossIncome: found.income.estimate?.toFixed(2) ?? "",
});

/** The boxes' amounts, as the save takes them: no thousands commas, and a blank income is null.
 *  `notNumbers` names each box to fix first. */
export function readFigures(typed: TypedFigures) {
  const amount = (field: FieldKey) => typed[field].replaceAll(",", "").trim();
  const grossIncome = amount("grossIncome") || null;
  const figures = {
    cash: amount("cash"),
    houseValue: amount("houseValue"),
    otherLiabilities: amount("otherLiabilities"),
    grossIncome,
  };
  const isNumber = (text: string | null) =>
    text !== "" && Number.isFinite(Number(text));
  const notNumbers = (
    ["cash", "houseValue", "otherLiabilities", "grossIncome"] as const
  )
    .filter((field) => !isNumber(figures[field]))
    .map((field) => LABELS[field]);
  return { figures, notNumbers };
}

function AmountBox({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (typed: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <FormField label={label}>
        <span className="flex items-center gap-2">
          <span className="text-muted" aria-hidden>
            $
          </span>
          <FormInput
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="text-right tabular-nums"
          />
        </span>
      </FormField>
      {children}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-muted text-xs">{children}</p>
);

/** A figure that can't be changed here, and where it is from. */
function ShownFigure({
  label,
  amount,
  note,
}: {
  label: string;
  amount: number;
  note: string;
}) {
  return (
    <div className="space-y-1 text-sm">
      <div className="flex justify-between gap-3">
        <span className="text-secondary font-medium">{label}</span>
        <span className="tabular-nums">{formatCurrency(amount)}</span>
      </div>
      <Note>{note}</Note>
    </div>
  );
}

export function CloseYearFigures({
  year,
  over,
  found,
  typed,
  onType,
  back,
  onContinue,
}: {
  year: number;
  over: boolean;
  found: ClosingFigures;
  typed: TypedFigures;
  onType: (typed: TypedFigures) => void;
  back: ReactNode;
  onContinue: () => void;
}) {
  const box = (field: FieldKey) => ({
    value: typed[field],
    onChange: (value: string) => onType({ ...typed, [field]: value }),
  });
  const missing = missingLinkedWarnings(found.missing, over);
  const note = incomeNote(found.income, year);
  const { notNumbers } = readFigures(typed);
  return (
    <div className="space-y-4">
      <p className="text-sm">{figuresIntro(year, over)}</p>
      <div className="max-w-md space-y-4">
        <AmountBox label={LABELS.cash} {...box("cash")}>
          <Note>{cashSourceNote(found.cashFetchedOn)}</Note>
          <WarningBox warnings={missing.cash} />
        </AmountBox>
        <AmountBox label={LABELS.houseValue} {...box("houseValue")} />
        <ShownFigure
          label="Mortgage"
          amount={found.mortgageBalance}
          note={FIGURE_NOTES.mortgage}
        />
        <WarningBox warnings={found.loanNotes} />
        <ShownFigure
          label="Other assets"
          amount={found.otherAssets}
          note={FIGURE_NOTES.otherAssets}
        />
        <AmountBox label={LABELS.otherLiabilities} {...box("otherLiabilities")}>
          <WarningBox warnings={missing.debts} />
        </AmountBox>
        <AmountBox label={incomeLabel(year)} {...box("grossIncome")}>
          {note && <Note>{note}</Note>}
          <Note>{FIGURE_NOTES.incomeBlank}</Note>
        </AmountBox>
      </div>
      <div className="bg-surface-primary sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t py-3">
        {notNumbers.length > 0 && (
          <p role="alert" className="w-full text-sm text-red-600">
            Not a number: {notNumbers.join(", ")}
          </p>
        )}
        {back}
        <Button onClick={onContinue} disabled={notNumbers.length > 0}>
          Continue
        </Button>
      </div>
    </div>
  );
}
