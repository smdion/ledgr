/** The chat eval's cheap checks on an answer's text, for the live run and for the recorded
 *  wrong answer: each figure it states comes from its tool results (the production answer
 *  check), its form fits the side panel, and no forbidden claim appears. */
import { statedFigures, unsourcedFigures } from "@/server/chat/answer-check";
import type { EvalCase } from "./cases";

/** What the side panel can't show, or a length past the prompt's. */
function formProblems(answer: string, maxWords: number): string[] {
  const problems: string[] = [];
  if (/^#{1,6}\s/m.test(answer)) problems.push("Markdown heading");
  if (answer.includes("**")) problems.push("Markdown bold");
  if (/^\s*\|.*\|\s*$/m.test(answer)) problems.push("Markdown table");
  const words = answer.split(/\s+/).filter(Boolean).length;
  if (words > maxWords) problems.push(`${words} words, over ${maxWords}`);
  return problems;
}

/** Everything the cheap checks find wrong with one answer; empty when it passes. An answer
 *  can repeat a figure the person's own questions stated, and a figure inside one of the
 *  case's `examples` isn't checked against the tools. */
export function answerProblems(
  answer: string,
  toolResults: readonly unknown[],
  evalCase: Pick<EvalCase, "maxWords" | "forbidden" | "questions" | "examples">,
) {
  const asked = new Set(
    statedFigures(evalCase.questions.join("\n")).map((f) => f.value),
  );
  const repeated = new Set(
    statedFigures(answer)
      .filter((f) => asked.has(f.value))
      .map((f) => f.text),
  );
  const claims = (evalCase.examples ?? []).reduce(
    (text, example) => text.split(example).join(" "),
    answer,
  );
  return {
    unsourced: unsourcedFigures(claims, toolResults).filter(
      (figure) => !repeated.has(figure),
    ),
    form: formProblems(answer, evalCase.maxWords),
    forbidden: evalCase.forbidden
      .filter((pattern) => pattern.test(answer))
      .map(String),
  };
}
