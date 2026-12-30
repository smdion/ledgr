/**
 * Projection Health's callouts, in the card's order: the contribution order, the glide path
 * and each rosy assumption. A callout is built only when its inputs are present.
 */
import type { PLAN_HEALTH_HEADINGS } from "@/lib/config/display-labels/retirement-projection";
import { validateContributionOrder } from "@/lib/pure/contributions/contribution-order";
import { checkGlidePath } from "@/lib/pure/simulation/glide-path";
import { detectRosyAssumptions } from "@/lib/pure/simulation/stress-test";
import type { GrowingPay } from "./growing-pay";

export type PlanHealthCallout = {
  /** Unique within the card. */
  key: string;
  kind: keyof typeof PLAN_HEALTH_HEADINGS;
  severity: "info" | "warn" | "danger";
  message: string;
};

export type PlanHealthInput = {
  accumulationOrder: readonly string[];
  currentAge: number;
  /** Today's stock share (0-100); null leaves the glide path out. */
  currentStockAllocationPercent: number | null;
  growingPay: readonly GrowingPay[];
  inflationRate: number | null;
};

export function planHealthCallouts(
  input: PlanHealthInput,
): PlanHealthCallout[] {
  const order = validateContributionOrder(input.accumulationOrder).map(
    (w): PlanHealthCallout => ({
      key: `contributionOrder-${w.position}-${w.severity}`,
      kind: "contributionOrder",
      severity: w.severity,
      message: w.message,
    }),
  );
  const glide =
    input.currentStockAllocationPercent === null
      ? null
      : checkGlidePath(input.currentAge, input.currentStockAllocationPercent);
  const rosy = detectRosyAssumptions(input.inflationRate, input.growingPay).map(
    (f): PlanHealthCallout => ({
      key: `assumptions-${f.field}`,
      kind: "assumptions",
      severity: "warn",
      message: f.message,
    }),
  );
  return [
    ...order,
    ...(glide
      ? [
          {
            key: "glidePath",
            kind: "glidePath",
            severity: glide.severity,
            message: glide.message,
          } as const,
        ]
      : []),
    ...rosy,
  ];
}
