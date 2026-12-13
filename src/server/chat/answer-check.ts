/** The chat's one check on an answer's figures: each dollar amount, percent
 *  and calendar year it states comes from what the model was sent. The chat
 *  eval grades with it too. */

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
export function statedFigures(answer: string): Stated[] {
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
    return numbers.some(
      (n) => Math.abs(Math.abs(n * 100) - stated.value) <= 0.051,
    );
  // An answer may round an amount, by up to half a percent.
  const slack = Math.max(1, stated.value * 0.005);
  return numbers.some((n) => Math.abs(Math.abs(n) - stated.value) <= slack);
}

/** The figures `answer` states that no tool result holds: the chat does no sums of its own. */
export function unsourcedFigures(
  answer: string,
  toolResults: readonly unknown[],
): string[] {
  const numbers = toolResults.flatMap((r) => numbersIn(r));
  return statedFigures(answer)
    .filter((s) => !matches(s, numbers))
    .map((s) => s.text);
}
