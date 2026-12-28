import type { useSandboxState } from "./use-what-if-sandbox";
import { formatCurrency } from "@/lib/utils/format";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  ContributionAddition,
  DeductionAddition,
} from "./what-if-additions";
import {
  WhatIfContributionsEditor,
  WhatIfDeductionsEditor,
} from "./what-if-editors";
import { WhatIfStep } from "./what-if-step";
import type { PaycheckPersonView } from "@/lib/hooks/use-paycheck-person-views";

export type WhatIfContributionsStepProps = {
  contributionProfileName: string | null;
  contribTotals: { annual: number; match: number };
  makeRealPendingId: number | null;
  /** Absent when the user can't save a contribution account. */
  onMakeAccountReal?: (addition: ContributionAddition) => void;
  /** Absent when the user can't save a deduction. */
  onMakeDeductionReal?: (addition: DeductionAddition, jobId: number) => void;
  paycheckLoading: boolean;
  sandbox: ReturnType<typeof useSandboxState>;
  views: PaycheckPersonView[];
};

export function WhatIfContributionsStep({
  contributionProfileName,
  contribTotals,
  makeRealPendingId,
  onMakeAccountReal,
  onMakeDeductionReal,
  paycheckLoading,
  sandbox,
  views,
}: WhatIfContributionsStepProps) {
  return (
    <WhatIfStep
      number={2}
      title={`Contributions${contributionProfileName ? ` — ${contributionProfileName}` : ""}`}
      description="What you and your employer put toward retirement/savings accounts, and what's deducted from your paycheck."
      headerExtra={
        views.length > 0 && contributionProfileName ? (
          <span className="text-xs font-semibold text-indigo-700">
            {formatCurrency(contribTotals.annual)}/yr you
            {contribTotals.match > 0 && (
              <> · {formatCurrency(contribTotals.match)}/yr employer match</>
            )}
          </span>
        ) : undefined
      }
    >
      {paycheckLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : views.length === 0 ? (
        <p className="text-caption text-faint italic">
          No active jobs to preview.
        </p>
      ) : (
        <WhatIfContributionsEditor
          views={views}
          activeFields={sandbox.contributionActiveFields}
          onEdit={sandbox.setContributionActiveField}
          onReset={sandbox.resetContributionActiveField}
          additions={sandbox.contributionAdditions}
          onAddAccount={sandbox.addContributionAddition}
          onUpdateAddition={sandbox.updateContributionAddition}
          onRemoveAddition={sandbox.removeContributionAddition}
          onMakeReal={onMakeAccountReal}
          makeRealPendingId={makeRealPendingId}
        />
      )}
      {!paycheckLoading && views.length > 0 && (
        <WhatIfDeductionsEditor
          views={views}
          deductionEdits={sandbox.deductionEdits}
          onEditDeduction={sandbox.setDeductionEdit}
          onResetDeduction={sandbox.resetDeductionEdit}
          additions={sandbox.deductionAdditions}
          onAddDeduction={sandbox.addDeduction}
          onUpdateAddition={sandbox.updateDeductionAddition}
          onRemoveAddition={sandbox.removeDeductionAddition}
          onMakeReal={onMakeDeductionReal}
          makeRealPendingId={makeRealPendingId}
        />
      )}
    </WhatIfStep>
  );
}
