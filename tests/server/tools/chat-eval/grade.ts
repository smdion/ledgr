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

/** A cite's dollars followed by a unit in the model's own words. */
const DOUBLED_UNIT =
  /\b(in today's dollars|in \d{4} dollars)[\s,]*(?:\1|in that year's (?:own )?dollars|in today's dollars)/i;

/** A bracket that opens with a word written just before it: "a Moderate glide path
 *  (Moderate)", "For 2047 (2047 (Alex 62, Sam 60))". */
function labelTwice(answer: string): string | undefined {
  for (const match of answer.matchAll(/\(([^\s(),]+)/g)) {
    const before = answer.slice(0, match.index).split(/\s+/).slice(-4);
    if (before.includes(match[1] ?? ""))
      return `${before.join(" ")}${match[0]}`;
  }
}

/** What the model reads, written into the answer: a JSON object ({"untrusted":"Alex"}) or
 *  a typed-text key (typedName). */
const WIRE_SHAPE = /\{\s*"[^"\n]*"?|\btyped[A-Z]\w*/;

/** A plan year as its cite writes it, "2072 (Alex 87, Sam 85)", and its sentence's rest. */
const PLAN_YEAR = /\b\d{4} \(([^()]+ \d{1,3})\)(?=([^.!?\n]*))/g;
const PLAN_YEAR_LABEL = /\b\d{4} \([^()]+ \d{1,3}\)/g;
const SNAPSHOT_DAY_OR_BASIS =
  /as recorded on [A-Z][a-z]{2} \d{1,2}, \d{4}|in (?:today's|\d{4}) dollars/g;

/** An age a plan year's cite writes, written again in the same sentence. */
function ageTwice(answer: string): string | undefined {
  for (const [said, ages = "", rest = ""] of answer.matchAll(PLAN_YEAR)) {
    const after = rest.replace(PLAN_YEAR_LABEL, "");
    const again = ages
      .split(", ")
      .map((pair) => pair.slice(pair.lastIndexOf(" ") + 1))
      .some((age) =>
        new RegExp(`(?<![\\d$.,])${age}(?![\\d%]|[.,]\\d)`).test(after),
      );
    if (again) return said + rest;
  }
}

/** An amount's dollars written again right after themselves in one paragraph: only other
 *  dollars between, or a new paragraph, say them again. */
function dollarsTwice(answer: string): string | undefined {
  for (const paragraph of answer.split(/\n\s*\n/)) {
    const marks: string[] = paragraph.match(SNAPSHOT_DAY_OR_BASIS) ?? [];
    const again = marks.find((mark, i) => i > 0 && marks[i - 1] === mark);
    if (again) return again;
  }
}

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Words in brackets that repeat words before them in the same sentence; an amount's dollars
 *  are dollarsTwice's. */
function bracketTwice(answer: string): string | undefined {
  for (const match of answer.matchAll(/\(([^()]+)\)/g)) {
    const inner = words((match[1] ?? "").replace(SNAPSHOT_DAY_OR_BASIS, ""));
    const sentence = answer
      .slice(0, match.index)
      .split(/[.!?]\s|\n/)
      .pop();
    if (inner.split(" ").length >= 4 && words(sentence ?? "").includes(inner))
      return match[1];
  }
}

/** What the side panel can't show, a unit, age, dollars or words written twice, or a
 *  length past the prompt's. */
function formProblems(answer: string, maxWords: number): string[] {
  const problems: string[] = [];
  if (/^#{1,6}\s/m.test(answer)) problems.push("Markdown heading");
  if (answer.includes("**")) problems.push("Markdown bold");
  if (/^\s*\|.*\|\s*$/m.test(answer)) problems.push("Markdown table");
  const wire = WIRE_SHAPE.exec(answer);
  if (wire) problems.push(`tool data written out: "${wire[0]}"`);
  const doubled = DOUBLED_UNIT.exec(answer);
  if (doubled) problems.push(`unit written twice: "${doubled[0]}"`);
  const age = ageTwice(answer);
  if (age) problems.push(`age written twice: "${age}"`);
  // A unit doubled beside its cite is the one problem, not a second run of dollars.
  const dollars = doubled ? undefined : dollarsTwice(answer);
  if (dollars) problems.push(`dollars written twice: "${dollars}"`);
  const bracket = bracketTwice(answer);
  if (bracket) problems.push(`words written twice: "${bracket}"`);
  const label = labelTwice(answer);
  if (label) problems.push(`label written twice: "${label}"`);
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
