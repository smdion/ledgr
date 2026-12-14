/** The chat eval's cheap checks on an answer: how it passed the production answer check, its
 *  form fits the side panel, and no forbidden claim appears. A recorded model answer goes
 *  through the same check (src/server/chat/cite.ts) as a live one. */
import { checkAnswer } from "@/server/chat/cite";
import type { CiteContext } from "@/server/chat/cite-render";
import type { EvalCase } from "./cases";

type Graded = Pick<
  EvalCase,
  "maxWords" | "forbidden" | "questions" | "examples"
>;

/** A cite's dollars followed by the same unit in the model's own words. */
const DOUBLED_UNIT =
  /\b(in today's dollars|in \d{4} dollars)[\s,]*(?:\1|in that year's own dollars)/i;

/** What the side panel can't show, a unit written twice, or a length past the prompt's. */
function formProblems(answer: string, maxWords: number): string[] {
  const problems: string[] = [];
  if (/^#{1,6}\s/m.test(answer)) problems.push("Markdown heading");
  if (answer.includes("**")) problems.push("Markdown bold");
  if (/^\s*\|.*\|\s*$/m.test(answer)) problems.push("Markdown table");
  const doubled = DOUBLED_UNIT.exec(answer);
  if (doubled) problems.push(`unit written twice: "${doubled[0]}"`);
  const words = answer.split(/\s+/).filter(Boolean).length;
  if (words > maxWords) problems.push(`${words} words, over ${maxWords}`);
  return problems;
}

/** Everything wrong with the answer the household is shown; `check` lists how the answer
 *  check failed it (empty when it passed first time). */
export function answerProblems(
  shown: string,
  check: readonly string[],
  evalCase: Graded,
) {
  return {
    check: [...check],
    form: formProblems(shown, evalCase.maxWords),
    forbidden: evalCase.forbidden
      .filter((pattern) => pattern.test(shown))
      .map(String),
  };
}

/** A recorded model answer through the production check, with the case's questions as the
 *  household's text. A figure inside one of the case's `examples` isn't checked. */
export function recordedProblems(
  raw: string,
  context: CiteContext,
  evalCase: Graded,
) {
  const claims = (evalCase.examples ?? []).reduce(
    (answer, example) => answer.split(example).join(" "),
    raw,
  );
  const result = checkAnswer(claims, {
    ...context,
    householdText: [...context.householdText, ...evalCase.questions],
  });
  const check = result.ok
    ? []
    : [`${result.failure.rule}: ${result.failure.said}`];
  return answerProblems(result.ok ? result.text : raw, check, evalCase);
}
