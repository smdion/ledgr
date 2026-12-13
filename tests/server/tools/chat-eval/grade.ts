/** The chat eval's cheap checks on an answer's text, for the live run and for the recorded
 *  wrong answer: each figure it states comes from its tool results, its form fits the side
 *  panel, and no forbidden claim appears. */
import type { EvalCase } from "./cases";

/** A figure as an answer states it. */
type Stated = {
  text: string;
  kind: "amount" | "percent" | "year";
  value: number;
};

const AMOUNT = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|K|M|million)?\b/g;
const PERCENT = /(\d+(?:\.\d+)?)\s?%/g;
const YEAR = /\b(?:19|20)\d{2}\b/g;
const SCALE: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, million: 1e6 };

/** Every dollar amount, percent and calendar year in `answer`. */
function statedFigures(answer: string): Stated[] {
  const amounts = [...answer.matchAll(AMOUNT)].map((m) => ({
    text: m[0].trim(),
    kind: "amount" as const,
    value: Number((m[1] ?? "").replaceAll(",", "")) * (SCALE[m[2] ?? ""] ?? 1),
  }));
  const percents = [...answer.matchAll(PERCENT)].map((m) => ({
    text: m[0],
    kind: "percent" as const,
    value: Number(m[1]),
  }));
  const years = [...answer.replace(AMOUNT, "").matchAll(YEAR)].map((m) => ({
    text: m[0],
    kind: "year" as const,
    value: Number(m[0]),
  }));
  return [...amounts, ...percents, ...years];
}

/** Every number anywhere in the tool results, a date as its year. */
function numbersIn(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") out.push(value);
  else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value))
    out.push(Number(value.slice(0, 4)));
  else if (Array.isArray(value)) for (const v of value) numbersIn(v, out);
  else if (typeof value === "object" && value !== null)
    for (const v of Object.values(value)) numbersIn(v, out);
  return out;
}

/** Whether a stated figure is one of the numbers, at its rounding. */
function matches(stated: Stated, numbers: readonly number[]): boolean {
  if (stated.kind === "year") return numbers.includes(stated.value);
  // A rate goes out as a fraction; the answer writes it as a percent.
  if (stated.kind === "percent")
    return numbers.some((n) => Math.abs(n * 100 - stated.value) <= 0.051);
  // An answer may round an amount, by up to half a percent.
  const slack = Math.max(1, stated.value * 0.005);
  return numbers.some((n) => Math.abs(Math.abs(n) - stated.value) <= slack);
}

/** The figures `answer` states that no tool result holds, nor the sum or difference of two
 *  amounts of one result (the prompt allows those). */
export function unsourcedFigures(
  answer: string,
  toolResults: readonly unknown[],
): string[] {
  const numbers = toolResults.flatMap((r) => numbersIn(r));
  const pairs = toolResults.flatMap((r) => {
    const own = numbersIn(r).filter((n) => Math.abs(n) >= 1);
    return own.flatMap((a, i) =>
      own.slice(i + 1).flatMap((b) => [a + b, Math.abs(a - b)]),
    );
  });
  return statedFigures(answer)
    .filter((s) => !matches(s, numbers))
    .filter((s) => s.kind !== "amount" || !matches(s, pairs))
    .map((s) => s.text);
}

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
