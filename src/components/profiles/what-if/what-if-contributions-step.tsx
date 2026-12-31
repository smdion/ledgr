import type { useSandboxState } from "./use-what-if-sandbox";
import { soFarLabel } from "@/lib/config/display-labels/view-notes";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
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
  /** The household's own money and the employer's in the view; null while loading. */
  contributionTotals: { own: number; match: number } | null;
  viewMode: ViewMode;
  /** The Tax Year picked, when it isn't this year. */
  pickedYear: number | undefined;
  makeRealPendingId: number | null;
  /** Absent when the user can't save a contribution account. */
  onMakeAccountReal?: (addition: ContributionAddition) => void;
  /** Absent when the user can't save a deduction. */
  onMakeDeductionReal?: (addition: DeductionAddition, jobId: number) => void;
  paycheckLoading: boolean;
  sandbox: ReturnType<typeof useSandboxState>;
  views: PaycheckPersonView[];
  /** Said in place of the editor when `views` is empty. */
  noPayText: string;
};

export function WhatIfContributionsStep({
  contributionProfileName,
  contributionTotals,
  viewMode,
  pickedYear,
  makeRealPendingId,
  onMakeAccountReal,
  onMakeDeductionReal,
  paycheckLoading,
  sandbox,
  views,
  noPayText,
}: WhatIfContributionsStepProps) {
  const isSoFar = viewMode === "ytd";
  const unit = isSoFar ? "" : "/yr";
  return (
    <WhatIfStep
      number={2}
      title={`Contributions${contributionProfileName ? ` — ${contributionProfileName}` : ""}`}
      description="What you and your employer put toward retirement/savings accounts, and what's deducted from your paycheck."
      headerExtra={
        views.length > 0 && contributionProfileName && contributionTotals ? (
          <span className="text-xs font-semibold text-indigo-700">
            {isSoFar && `${soFarLabel(pickedYear)} `}
            {formatCurrency(contributionTotals.own)}
            {unit} you
            {contributionTotals.match > 0 && (
              <>
                {" "}
                · {formatCurrency(contributionTotals.match)}
                {unit} employer match
              </>
            )}
          </span>
        ) : undefined
      }
    >
      {paycheckLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : views.length === 0 ? (
        <p className="text-caption text-faint italic">{noPayText}</p>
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
