import { formatCurrency } from "@/lib/utils/format";

export function PlanTimeRows({
  yearsToRet,
  firstYear,
  retirementYear,
  retired,
  portfolioTotal,
}: {
  yearsToRet: number;
  firstYear: number;
  retirementYear: number;
  retired: boolean;
  portfolioTotal: number;
}) {
  return (
    <>
      <div className="flex justify-between">
        {retired ? (
          <>
            <span className="text-muted">Retired since</span>
            <span className="text-primary">{retirementYear}</span>
          </>
        ) : (
          <>
            <span className="text-muted">Years to retirement</span>
            <span className="text-primary">
              {yearsToRet} yrs{" "}
              <span className="text-caption text-faint">
                ({firstYear} → {retirementYear})
              </span>
            </span>
          </>
        )}
      </div>
      <div className="flex justify-between">
        <span className="text-muted">Retirement accounts</span>
        <span className="text-primary">{formatCurrency(portfolioTotal)}</span>
      </div>
    </>
  );
}

export function RetirementBudgetRow({
  retirementBudget,
}: {
  retirementBudget: number;
}) {
  return (
    <>
      {retirementBudget > 0 && (
        <div className="flex justify-between">
          <span className="text-muted">Retirement budget</span>
          <span className="text-primary">
            {formatCurrency(retirementBudget)}/yr
          </span>
        </div>
      )}
    </>
  );
}
