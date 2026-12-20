import { yearOfPlanAge } from "@/lib/pure/household/plan-age";
import { retirementFigures } from "@/lib/pure/retirement/retirement-card-figures";
import type { RouterOutputs } from "@/lib/trpc";
import type { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";

type ReadyProjection = Extract<
  NonNullable<ReturnType<typeof useDashboardProjection>["data"]>,
  { settings: unknown }
>;

/** The card's figures, with the plan ages it names as calendar years. */
export function retirementCardFigures(
  projected: ReadyProjection & {
    result: NonNullable<ReadyProjection["result"]>;
  },
  nestEgg: RouterOutputs["projection"]["readings"]["getNestEgg"] | undefined,
) {
  const firstRow = projected.result.projectionByYear[0] ?? {
    year: new Date().getFullYear(),
    age: 0,
  };
  return {
    ...retirementFigures(projected, firstRow.age, nestEgg?.atRetirement),
    settings: projected.settings,
    yearOf: (age: number) => yearOfPlanAge(firstRow, age),
  };
}
