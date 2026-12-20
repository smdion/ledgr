"use client";

/** The "Close <year>" window: the year's figures, which can be corrected, then the close, which
 *  saves them in one go, as they were shown. */

import { useState } from "react";
import { X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Modal, ModalCancel } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { QueryBoundary } from "@/components/ui/query-boundary";
import { useInvalidateYearEnd } from "@/lib/hooks/use-invalidate-year-end";
import { toast } from "@/lib/hooks/use-toast";
import { useToday } from "@/lib/hooks/use-today";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { friendlyMutationError } from "@/lib/utils/mutation-error";
import { missingLinkedWarnings } from "@/lib/config/close-year-words";
import {
  CloseYearFigures,
  readFigures,
  typedFrom,
  type TypedFigures,
} from "./close-year-figures";
import { CloseYearReview } from "./close-year-review";
import type { AccountRow, AnnualRow } from "./types";

export function CloseYearWindow({
  year,
  annualRows,
  accountRows,
  onClose,
}: {
  year: number;
  annualRows: AnnualRow[];
  accountRows: AccountRow[];
  onClose: () => void;
}) {
  const over = calendarDateOf(useToday()) >= `${year}-12-31`;
  // Not kept between openings: a loan or a debt can change in between.
  const found = trpc.performance.getYearCloseFigures.useQuery(
    { year },
    { gcTime: 0 },
  );
  const refreshYear = useInvalidateYearEnd();
  const closeYear = trpc.performance.finalizeYear.useMutation({
    onSuccess: async () => {
      toast(`${year} is closed.`, "success");
      onClose();
      await refreshYear();
    },
  });
  const [reviewing, setReviewing] = useState(false);
  const [typed, setTyped] = useState<TypedFigures | null>(null);
  const shown = typed ?? (found.data && typedFrom(found.data));

  const body = () => {
    if (!found.data || !shown)
      return (
        <QueryBoundary
          query={found}
          what="the year's figures"
          fallback={<p className="text-muted text-sm">Loading figures...</p>}
        />
      );
    if (!reviewing)
      return (
        <CloseYearFigures
          year={year}
          over={over}
          found={found.data}
          typed={shown}
          onType={setTyped}
          back={
            <ModalCancel>
              <Button variant="secondary">Cancel</Button>
            </ModalCancel>
          }
          onContinue={() => setReviewing(true)}
        />
      );
    const { figures } = readFigures(shown);
    const { grossIncome } = figures;
    const missing = missingLinkedWarnings(found.data.missing, over);
    return (
      <CloseYearReview
        year={year}
        over={over}
        rows={annualRows}
        accounts={accountRows.filter((a) => a.year === year)}
        figures={{
          otherAssets: found.data.otherAssets,
          mortgageBalance: found.data.mortgageBalance,
          cash: Number(figures.cash),
          houseValue: Number(figures.houseValue),
          otherLiabilities: Number(figures.otherLiabilities),
          grossIncome: grossIncome === null ? null : Number(grossIncome),
        }}
        warnings={[...found.data.loanNotes, ...missing.cash, ...missing.debts]}
        isPending={closeYear.isPending}
        refusal={closeYear.error && friendlyMutationError(closeYear.error)}
        back={
          <Button
            variant="secondary"
            disabled={closeYear.isPending}
            onClick={() => {
              closeYear.reset();
              setReviewing(false);
            }}
          >
            Back
          </Button>
        }
        onClose={() => closeYear.mutate({ year, figures })}
      />
    );
  };

  return (
    <Modal
      onClose={onClose}
      label={`Close ${year}`}
      busy={closeYear.isPending}
      closeOnBackdrop={false}
      className="bg-surface-primary flex h-full w-full flex-col overflow-hidden shadow-xl sm:mx-4 sm:h-auto sm:max-h-[90vh] sm:max-w-4xl sm:rounded-lg sm:border"
    >
      <div className="space-y-2 border-b px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between">
          <h2 className="text-primary text-lg font-semibold">Close {year}</h2>
          <ModalCancel>
            <Button variant="ghost" aria-label="Close window">
              <X className="h-4 w-4" />
            </Button>
          </ModalCancel>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pt-4 sm:px-6">{body()}</div>
    </Modal>
  );
}
