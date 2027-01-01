import type { useSandboxState } from "./use-what-if-sandbox";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { formatCurrency } from "@/lib/utils/format";
import { Skeleton } from "@/components/ui/skeleton";
import { WhatIfPaycheckSummary } from "./what-if-paycheck-summary";
import { WhatIfStep } from "./what-if-step";
import { WhatIfSalaryEditor } from "./what-if-salary-editor";
import type { PaycheckPersonView } from "@/lib/hooks/use-paycheck-person-views";

export type WhatIfSalaryStepProps = {
  netMonthlyIncome: number | null;
  paycheckLoading: boolean;
  salaryProfileName: string | null;
  sandbox: ReturnType<typeof useSandboxState>;
  views: PaycheckPersonView[];
  /** Said in place of the editor when `views` is empty. */
  noPayText: string;
  /** The pay the take-home line shows: `views`, or the real pay for Year to date. */
  shownPay: PaycheckPersonView[];
  viewMode: ViewMode;
  /** The Tax Year picked, when it isn't this year. */
  pickedYear: number | undefined;
};

export function WhatIfSalaryStep({
  netMonthlyIncome,
  paycheckLoading,
  salaryProfileName,
  sandbox,
  views,
  noPayText,
  shownPay,
  viewMode,
  pickedYear,
}: WhatIfSalaryStepProps) {
  return (
    <WhatIfStep
      number={1}
      title={`Paycheck${salaryProfileName ? ` — ${salaryProfileName}` : ""}`}
      description="Edit salary or bonus to see the resulting take-home pay."
      headerExtra={
        netMonthlyIncome != null ? (
          <span className="text-xs font-semibold text-indigo-700">
            {formatCurrency(netMonthlyIncome)}/mo net
          </span>
        ) : undefined
      }
    >
      {paycheckLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : views.length === 0 ? (
        <p className="text-caption text-faint italic">{noPayText}</p>
      ) : (
        <div className="space-y-3">
          <WhatIfSalaryEditor
            views={views}
            entries={sandbox.salaryEntries}
            onChange={sandbox.setSalaryField}
          />
          <WhatIfPaycheckSummary
            views={shownPay}
            viewMode={viewMode}
            pickedYear={pickedYear}
          />
        </div>
      )}
    </WhatIfStep>
  );
}
