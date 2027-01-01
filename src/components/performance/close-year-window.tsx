"use client";

/** The "Close <year>" window: balances, money in and out, the year's other figures, then the close.
 *  Steps 1 and 2 save as they go; step 4 saves the rest in one go, as it was shown. */

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Modal, ModalCancel } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { QueryBoundary } from "@/components/ui/query-boundary";
import { toast } from "@/lib/hooks/use-toast";
import { useToday } from "@/lib/hooks/use-today";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { friendlyMutationError } from "@/lib/utils/mutation-error";
import {
  CLOSE_YEAR_STEPS,
  missingLinkedWarnings,
  moneyIntro,
} from "@/lib/config/close-year-words";
import {
  recordedVerdict,
  yearGetsCloseRecord,
} from "@/lib/pure/net-worth/year-close-record";
import { CloseYearBalances, useYearEndSnapshot } from "./close-year-balances";
import {
  CloseYearFigures,
  readFigures,
  typedFrom,
  type TypedFigures,
} from "./close-year-figures";
import { CloseYearReview } from "./close-year-review";
import { UpdatePerformanceForm } from "./update-performance-form";
import type { AccountRow, AnnualRow } from "./types";

type Step = 1 | 2 | 3 | 4;

/** The steps, the current one marked; on a phone, its number and name alone. */
function StepLine({ step }: { step: Step }) {
  return (
    <>
      <p className="text-muted text-sm sm:hidden">
        Step {step} of {CLOSE_YEAR_STEPS.length}:{" "}
        <span className="text-primary font-medium">
          {CLOSE_YEAR_STEPS[step - 1]}
        </span>
      </p>
      <ol className="text-muted hidden gap-4 text-sm sm:flex">
        {CLOSE_YEAR_STEPS.map((name, index) => (
          <li
            key={name}
            aria-current={index + 1 === step ? "step" : undefined}
            className={index + 1 === step ? "text-primary font-semibold" : ""}
          >
            {index + 1} {name}
          </li>
        ))}
      </ol>
    </>
  );
}

/** The window around a step: its title, the steps and the scrolling body. It fills a phone. */
function Frame({
  year,
  step,
  busy,
  onClose,
  children,
}: {
  year: number;
  step: Step;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      onClose={onClose}
      label={`Close ${year}`}
      busy={busy}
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
        <StepLine step={step} />
      </div>
      <div className="flex-1 overflow-y-auto px-4 pt-4 sm:px-6">{children}</div>
    </Modal>
  );
}

const Loading = ({ what }: { what: string }) => (
  <p className="text-muted pb-4 text-sm">Loading {what}...</p>
);

/** Whether the year's record would say the Simulation hasn't run, by the reading it keeps.
 *  Asked again on coming back to the tab, after a run in another one. */
function useSimulationNotRun(year: number, today: string, asked: boolean) {
  const { data } = trpc.projection.readings.getPlanVerdict.useQuery(undefined, {
    enabled: asked && yearGetsCloseRecord(year, Number(today.slice(0, 4))),
    staleTime: 0,
    refetchOnWindowFocus: "always",
  });
  const kept = data && recordedVerdict(data, data.run);
  return (
    kept?.status === "recorded" &&
    "absent" in kept.simulation &&
    kept.simulation.absent === "notRun"
  );
}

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
  const today = calendarDateOf(useToday());
  const yearEnd = `${year}-12-31`;
  const over = today >= yearEnd;

  const last = useYearEndSnapshot(year);
  // Not kept between openings: a loan or a debt can change in between.
  const found = trpc.performance.getYearCloseFigures.useQuery(
    { year },
    { gcTime: 0 },
  );
  // The steps save the plan's starting balances, so every page is refreshed.
  const utils = trpc.useUtils();
  const refreshYear = () => utils.invalidate();
  const closeYear = trpc.performance.finalizeYear.useMutation({
    onSuccess: async () => {
      toast(`${year} is closed.`, "success");
      onClose();
      await refreshYear();
    },
  });
  const [chosen, setStep] = useState<Step | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [typed, setTyped] = useState<TypedFigures | null>(null);
  // Before Dec 31 step 1 always opens first: it says the year isn't over.
  const balancesSaved = over && last.data?.snapshot.snapshotDate === yearEnd;
  const step = chosen ?? (balancesSaved ? 2 : 1);
  const simulationNotRun = useSimulationNotRun(year, today, step === 4);

  /** The next step's form fills once, so it opens on refreshed rows. */
  const saved = async (next: Step) => {
    setRefreshing(true);
    await refreshYear();
    setStep(next);
    setRefreshing(false);
  };
  const back = (to: Step) => (
    <Button
      variant="secondary"
      disabled={closeYear.isPending}
      onClick={() => {
        closeYear.reset();
        setStep(to);
      }}
    >
      Back
    </Button>
  );

  const accounts = accountRows.filter((a) => a.year === year);
  const shown = typed ?? (found.data && typedFrom(found.data));

  const body = () => {
    if (refreshing || (chosen === null && last.isLoading))
      return <Loading what="balances" />;
    if (step === 1)
      return (
        <CloseYearBalances
          year={year}
          date={over ? yearEnd : today}
          over={over}
          onCancel={onClose}
          onSaved={() => void saved(2)}
          onContinue={() => setStep(2)}
        />
      );
    if (step === 2)
      return (
        <div className="space-y-4 pb-4">
          <p className="text-sm">{moneyIntro(year)}</p>
          {accounts.some((a) => a.isActive) ? (
            <UpdatePerformanceForm
              currentYear={year}
              accountRows={accounts}
              closing
              onClose={() => setStep(1)}
              onSaved={() => void saved(3)}
            />
          ) : (
            <div className="flex items-center justify-end gap-3">
              <p className="text-muted flex-1 text-sm">
                No open accounts in {year}.
              </p>
              {back(1)}
              <Button onClick={() => setStep(3)}>Continue</Button>
            </div>
          )}
        </div>
      );
    if (!found.data || !shown)
      return (
        <QueryBoundary
          query={found}
          what="the year's figures"
          fallback={<Loading what="figures" />}
        />
      );
    if (step === 3)
      return (
        <CloseYearFigures
          year={year}
          over={over}
          found={found.data}
          typed={shown}
          onType={setTyped}
          back={back(2)}
          onContinue={() => setStep(4)}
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
        accounts={accounts}
        figures={{
          otherAssets: found.data.otherAssets,
          mortgageBalance: found.data.mortgageBalance,
          cash: Number(figures.cash),
          houseValue: Number(figures.houseValue),
          otherLiabilities: Number(figures.otherLiabilities),
          grossIncome: grossIncome === null ? null : Number(grossIncome),
        }}
        warnings={[...found.data.loanNotes, ...missing.cash, ...missing.debts]}
        simulationNotRun={simulationNotRun}
        isPending={closeYear.isPending}
        refusal={closeYear.error && friendlyMutationError(closeYear.error)}
        back={back(3)}
        onClose={() => closeYear.mutate({ year, figures })}
      />
    );
  };

  return (
    <Frame year={year} step={step} busy={closeYear.isPending} onClose={onClose}>
      {body()}
    </Frame>
  );
}
