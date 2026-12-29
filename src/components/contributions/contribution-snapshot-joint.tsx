import type { RouterOutputs } from "@/lib/trpc";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { formatCurrency } from "@/lib/utils/format";
import { JointAccountBar } from "./joint-account-bar";
import { isNotRecorded, SoFarMoney } from "./so-far-money";

type JointCard =
  RouterOutputs["contribution"]["computeSummary"]["jointAccountTypes"][number];

/** A joint account's contributions in a view, shown once for the household. */
export function renderJointAccount(
  card: JointCard | undefined,
  viewMode: ViewMode,
  householdMult: number,
  ratePerPeriod: string,
) {
  if (!card) return null;
  const account = { ...card, ...card.views[viewMode] };
  // A year-to-date amount isn't a rate.
  const suffix = viewMode === "ytd" ? "" : ratePerPeriod;
  return (
    <div className="mb-3">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">
          <SoFarMoney card={card} viewMode={viewMode}>
            {formatCurrency(account.employeeContrib * householdMult)}
            {suffix}
          </SoFarMoney>
        </span>
        {account.employerMatch > 0 && (
          <span className="text-muted text-sm">
            +{formatCurrency(account.employerMatch * householdMult)}{" "}
            <span className="text-faint text-xs">
              {account.employerMatchLabel}
            </span>
          </span>
        )}
      </div>
      {!isNotRecorded(card, viewMode) && (
        <JointAccountBar
          account={account}
          multiplier={householdMult}
          suffix={suffix}
          valueLabel="Total value"
        />
      )}
    </div>
  );
}
