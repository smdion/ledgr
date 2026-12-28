import { roundToCents } from "@/lib/utils/math";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";

export type AccountViewMetrics = {
  employeeContrib: number;
  employerMatch: number;
  totalContrib: number;
  fundingPct: number;
  fundingMissing: number;
  pctOfSalaryToMax: number | null;
};

export type ViewAwareTotals = {
  retirementWithoutMatch: number;
  retirementWithMatch: number;
  portfolioWithoutMatch: number;
  portfolioWithMatch: number;
  totalWithoutMatch: number;
  totalWithMatch: number;
  /** The pay a savings rate divides by (payByView). */
  compensation: number;
};

function limitMetrics(
  towardLimit: number,
  limit: number | null,
  salary: number,
): {
  fundingPct: number;
  fundingMissing: number;
  pctOfSalaryToMax: number | null;
} {
  if (limit === null || limit <= 0)
    return { fundingPct: 0, fundingMissing: 0, pctOfSalaryToMax: null };
  const missing = Math.max(0, limit - towardLimit);
  const pctOfSalaryToMax =
    salary > 0 && missing > 0
      ? roundToCents((missing / salary) * 100 * 100) / 100
      : salary > 0
        ? 0
        : null;
  return {
    fundingPct: towardLimit / limit,
    fundingMissing: missing,
    pctOfSalaryToMax,
  };
}

export function computeViewAwareAccountMetrics(input: {
  projected: { employeeContrib: number; employerMatch: number };
  blended: { employeeContrib: number; employerMatch: number };
  ytdActual: { contributions: number; employerMatch: number } | null;
  limit: number | null;
  salary: number;
  matchCountsTowardLimit: boolean;
}): Record<ViewMode, AccountViewMetrics> {
  const {
    projected,
    blended,
    ytdActual,
    limit,
    salary,
    matchCountsTowardLimit,
  } = input;

  function buildView(
    emp: number,
    match: number,
    isYtd: boolean,
  ): AccountViewMetrics {
    const total = emp + match;
    const toward = matchCountsTowardLimit ? total : emp;
    const lm = limitMetrics(toward, limit, salary);
    return {
      employeeContrib: roundToCents(emp),
      employerMatch: roundToCents(match),
      totalContrib: roundToCents(total),
      fundingPct: lm.fundingPct,
      fundingMissing: lm.fundingMissing,
      pctOfSalaryToMax: isYtd ? null : lm.pctOfSalaryToMax,
    };
  }

  const projectionView = buildView(
    projected.employeeContrib,
    projected.employerMatch,
    false,
  );

  if (!ytdActual) {
    return {
      projected: projectionView,
      blended: projectionView,
      ytd: projectionView,
    };
  }

  const blendedView = buildView(
    blended.employeeContrib,
    blended.employerMatch,
    false,
  );
  const ytdView = buildView(
    ytdActual.contributions,
    ytdActual.employerMatch,
    true,
  );

  return { projected: projectionView, blended: blendedView, ytd: ytdView };
}

export function computeViewAwareTotals(input: {
  projected: {
    retirementWithoutMatch: number;
    retirementWithMatch: number;
    portfolioWithoutMatch: number;
    portfolioWithMatch: number;
  };
  blended: {
    retirementWithoutMatch: number;
    retirementWithMatch: number;
    portfolioWithoutMatch: number;
    portfolioWithMatch: number;
  };
  /** Null: no actuals, so every view reads the planned year. All $0 is a real $0. */
  ytdActuals: {
    retirement: number;
    portfolio: number;
    retirementMatch: number;
    portfolioMatch: number;
  } | null;
  /** The pay each view's savings rate divides by (payByView). */
  pay: Record<ViewMode, number>;
}): Record<ViewMode, ViewAwareTotals> {
  const { projected, blended, ytdActuals, pay } = input;

  function buildView(src: typeof projected, view: ViewMode): ViewAwareTotals {
    const totalWithout = src.retirementWithoutMatch + src.portfolioWithoutMatch;
    const totalWith = src.retirementWithMatch + src.portfolioWithMatch;
    return {
      retirementWithoutMatch: src.retirementWithoutMatch,
      retirementWithMatch: src.retirementWithMatch,
      portfolioWithoutMatch: src.portfolioWithoutMatch,
      portfolioWithMatch: src.portfolioWithMatch,
      totalWithoutMatch: totalWithout,
      totalWithMatch: totalWith,
      compensation: pay[view],
    };
  }

  const projectionView = buildView(projected, "projected");

  if (!ytdActuals) {
    return {
      projected: projectionView,
      blended: buildView(projected, "blended"),
      ytd: buildView(projected, "ytd"),
    };
  }

  const blendedView = buildView(blended, "blended");

  const ytdRetWithout = roundToCents(ytdActuals.retirement);
  const ytdRetWith = roundToCents(
    ytdActuals.retirement + ytdActuals.retirementMatch,
  );
  const ytdPortWithout = roundToCents(ytdActuals.portfolio);
  const ytdPortWith = roundToCents(
    ytdActuals.portfolio + ytdActuals.portfolioMatch,
  );
  const ytdView = buildView(
    {
      retirementWithoutMatch: ytdRetWithout,
      retirementWithMatch: ytdRetWith,
      portfolioWithoutMatch: ytdPortWithout,
      portfolioWithMatch: ytdPortWith,
    },
    "ytd",
  );

  return { projected: projectionView, blended: blendedView, ytd: ytdView };
}
