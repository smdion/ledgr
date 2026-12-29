/** First-run setup's last step: the plan verdict reading's Projection half as one sentence. */
import { formatCurrency } from "@/lib/utils/format";
import { PLAN_FAILURE_TEXT } from "./plan-failure";

type FirstAnswer = {
  /** The first year the plan fails, with everyone's age; null when it holds. */
  failure: { label: string; reason: keyof typeof PLAN_FAILURE_TEXT } | null;
  endYear: number | null;
};

/** The sentence always says what savings it counts: the balance typed in setup, or none (null). */
export function firstAnswerSentence(
  { failure, endYear }: FirstAnswer,
  savings: number | null,
): string {
  const outcome = failure
    ? PLAN_FAILURE_TEXT[failure.reason](failure.label)
    : `lasts through ${endYear}`;
  const counted =
    savings === null
      ? "With no savings entered yet"
      : `With the ${formatCurrency(savings, 0)} you entered`;
  return `${counted}, your money ${outcome}.`;
}
