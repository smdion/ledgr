/** The Coast FIRE headline as one sentence: the Coast FIRE reading's, which the Contributions
 *  note and the advisor report show. */
import {
  RETIRED_PLAN_FAILS,
  RETIRED_PLAN_HOLDS,
} from "@/lib/config/display-labels/retirement-projection";
import { COAST_FIRE_SENTENCES } from "@/lib/config/display-labels/coast-fire-sentences";
import type { CoastFireHeadline } from "./coast-fire-headline";

/** The Retirement card's headline as a sentence: marked Baseline's until the Simulation runs;
 *  empty when there is no answer yet. */
export function coastFireSentence(
  headline: CoastFireHeadline,
  stopLabel: (age: number) => string,
): string {
  const sentences = COAST_FIRE_SENTENCES;
  const when = (age: number | "already") =>
    age === "already" ? sentences.today : sentences.inYear(stopLabel(age));
  switch (headline.kind) {
    case "baseline":
      return headline.answer === "retiredPlanHolds"
        ? sentences.baselineRetiredPlanHolds
        : sentences.baseline(when(headline.answer));
    case "already":
      return sentences.both(when("already"));
    case "retiredPlanHolds":
      return RETIRED_PLAN_HOLDS;
    case "age":
      return sentences.both(when(headline.age));
    case "stopTodayFails":
      return sentences.stopTodayFails(when(headline.age));
    case "notReachable":
      if (headline.why === "retiredPlanFails") return RETIRED_PLAN_FAILS;
      return headline.why === "simulatedFails"
        ? sentences.simulatedFails
        : sentences.needsContributions;
    case "none":
      return "";
  }
}
