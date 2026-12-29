/** First-run setup's last step: the plan verdict reading's Projection half as one sentence. */
import { PLAN_FAILURE_TEXT } from "./plan-failure";

type FirstAnswer = {
  /** The first year the plan fails, with everyone's age; null when it holds. */
  failure: { label: string; reason: keyof typeof PLAN_FAILURE_TEXT } | null;
  endYear: number | null;
};

/** Setup asks for no accounts, so the sentence always says that no savings are counted. */
export function firstAnswerSentence({ failure, endYear }: FirstAnswer): string {
  const outcome = failure
    ? PLAN_FAILURE_TEXT[failure.reason](failure.label)
    : `lasts through ${endYear}`;
  return `With no savings entered yet, your money ${outcome}.`;
}
