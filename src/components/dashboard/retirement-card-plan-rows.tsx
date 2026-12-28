import { formatCurrency } from "@/lib/utils/format";

export function PlanTimeRows({
  yearsToRet,
  result,
  yearOf,
  retirementAge,
  portfolioTotal,
}: {
  yearsToRet: number;
  result: { projectionByYear: { year: number }[] };
  yearOf: (age: number) => number;
  retirementAge: number;
  portfolioTotal: number;
}) {
  const firstYear = result.projectionByYear[0]?.year;
  const retirementYear = yearOf(retirementAge);
  // A year already past has no countdown to it.
  const retired = firstYear !== undefined && retirementYear < firstYear;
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
