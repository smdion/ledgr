/** explain_calculation: how Ledgr works a figure out (calculation register,
 *  Methodology) and Help's chat security and figure checks pages, all from
 *  gen-chat-docs.ts's extract. No query and no household figures. */
import { z } from "zod/v4";
import { CALCULATION_ALIASES } from "./explain-aliases";
import docs from "./generated/chat-docs.json";
import type { ChatTool } from "./registry";

const MAX_ROWS = 3;
const MAX_EXCERPTS = 2;
const MAX_EXCERPT_CHARS = 1500;
const MAX_NOT_MODELLED = 5;

type Row = (typeof docs.calculations.rows)[number];
type Excerpt = (typeof docs.methodology)[number];

const byId = new Map(docs.calculations.rows.map((row) => [row.id, row]));
const notes: Record<string, string> = docs.calculations.notes;

/** Words too common to tell one calculation from another. */
const COMMON = new Set(
  "the and for how does what our are why this that with from you your much many when each year years ledgr".split(
    " ",
  ),
);

/** The words a text is matched on: lower case, three letters or more. */
function wordsOf(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9%'-]{3,}/g) ?? [];
  return words.filter((word) => !COMMON.has(word));
}

/** How many of `words` the text holds. */
function score(words: readonly string[], text: string): number {
  const held = new Set(wordsOf(text));
  return words.filter((word) => held.has(word)).length;
}

/** The best `limit` of `items` by points, best first; none without a point. */
function best<T>(
  items: readonly T[],
  points: (item: T) => number,
  limit: number,
): T[] {
  return items
    .map((item) => ({ item, points: points(item) }))
    .filter((m) => m.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map((m) => m.item);
}

/** The rows a query names: an alias's rows first, then word matches on
 *  what each row computes. */
function rowsFor(query: string): Row[] {
  const lower = query.toLowerCase();
  const aliased = Object.entries(CALCULATION_ALIASES)
    .filter(([phrase]) => lower.includes(phrase))
    .flatMap(([, ids]) => ids.flatMap((id) => byId.get(id) ?? []));
  const words = wordsOf(query);
  const matched = best(
    docs.calculations.rows,
    (row) => score(words, row.computes),
    MAX_ROWS,
  );
  return [...new Set([...aliased, ...matched])].slice(0, MAX_ROWS);
}

/** An excerpt's text within the cap: the lines holding the most of
 *  `words` are kept first, and shown in the page's order. */
function excerptText(lines: readonly string[], words: readonly string[]) {
  const whole = lines.join("\n");
  if (whole.length <= MAX_EXCERPT_CHARS) return whole;
  const ranked = lines
    .map((line, i) => ({ i, points: score(words, line) }))
    .sort((a, b) => b.points - a.points);
  const kept = new Set<number>();
  let size = 0;
  for (const { i } of ranked) {
    const length = (lines[i]?.length ?? 0) + 1;
    if (size + length > MAX_EXCERPT_CHARS) continue;
    kept.add(i);
    size += length;
  }
  const text = lines.filter((_, i) => kept.has(i)).join("\n");
  return text || whole.slice(0, MAX_EXCERPT_CHARS);
}

/** The Methodology excerpts on `words`, a heading's words counting most. */
function excerptsFor(words: readonly string[]) {
  const points = (e: Excerpt) =>
    3 * score(words, `${e.section} ${e.heading ?? ""}`) +
    score(words, e.text.join(" "));
  return best(docs.methodology, points, MAX_EXCERPTS).map((e) => ({
    page: e.page,
    section: e.heading ? `${e.section}: ${e.heading}` : e.section,
    text: excerptText(e.text, words),
  }));
}

/** A row as the model is sent it, with its section's note. */
function shown(row: Row) {
  const note = notes[row.section];
  return {
    id: row.id,
    computes: row.computes,
    authority: row.authority,
    status: row.status,
    tests: row.tests,
    knownGaps: row.gaps,
    ...(note ? { sectionNote: note } : {}),
  };
}

const input = z
  .strictObject({
    id: z
      .string()
      .regex(/^[A-Z]+-\d+$/)
      .optional()
      .describe("A calculation id, such as SIM-09."),
    query: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe('A figure\'s label or a term, such as "Spending raise".'),
  })
  .refine((given) => (given.id === undefined) !== (given.query === undefined), {
    message: "Give exactly one of id or query.",
  });

/** A query about the chat's own privacy. "Secure" alone is not enough:
 *  Social Security and the SECURE Act are calculation terms. */
const CHAT_PRIVACY = /\b(chat|anthropic|privacy|encrypt\w*|api key)\b/i;

/** Help's security page, whole: never cut to the excerpt cap. */
function securityPage() {
  return {
    found: true as const,
    about:
      "Ledgr's Help page on what the chat sends, stores and logs, and what it does not protect. Say only what it says, and add no claim about Anthropic.",
    chatSecurity: docs.security,
  };
}

/** A query on whether Ledgr's figures can be trusted, or how they're tested.
 *  "Trust" or "accurate" must name the figures: a trust account is a row. */
const TRUST_WORD = /\b(?:trust|reliable|accurate|accuracy)\b/i;
const ALL_FIGURES =
  /\b(?:figures|numbers|math|calculations|ledgr|projection|simulation)\b/i;
const HOW_TESTED =
  /\bhow (?:is|are) [\w ]{1,40} tested\b|\bchecks? (?:its|the|your) (?:figures|math|numbers)\b/i;

function asksFigureTrust(query: string): boolean {
  return (
    HOW_TESTED.test(query) ||
    (TRUST_WORD.test(query) && ALL_FIGURES.test(query))
  );
}

/** Help's page on how Ledgr checks its figures, whole. */
function figureChecksPage() {
  return {
    found: true as const,
    about:
      "Ledgr's Help page on how its figures are checked: what is tested against outside sources, what is Ledgr's own rule, what is left out, and that its figures are forecasts. Say only what it says; for one figure, call again with its label.",
    figureChecks: docs.figureChecks,
  };
}

/** The answer for one id or query; `found: false` names what was tried. */
export function explainCalculation(given: z.output<typeof input>) {
  if (given.query && CHAT_PRIVACY.test(given.query)) return securityPage();
  if (given.query && asksFigureTrust(given.query)) return figureChecksPage();
  const tried = given.id ?? given.query ?? "";
  const rows = given.id
    ? [byId.get(given.id)].flatMap((row) => row ?? [])
    : rowsFor(tried);
  const words = wordsOf(
    given.query ?? rows.map((row) => row.computes).join(" "),
  );
  const notModelled = given.query
    ? best(
        docs.calculations.notModelled,
        (r) => score(words, `${r.rule} ${r.affects}`),
        MAX_NOT_MODELLED,
      )
    : [];
  const methodology = excerptsFor(words);
  if (!rows.length && !notModelled.length && !methodology.length)
    return {
      found: false as const,
      tried,
      hint: "Try the figure's label, or a calculation id.",
    };
  return {
    found: true as const,
    about:
      "How Ledgr computes this in general. The household's own figures come from the other tools; none are here. A row's status rates its source: Verified means the rule was checked against that source, not that Ledgr's code is right. Its tests say how the code is tested.",
    rows: rows.map(shown),
    methodology,
    ...(notModelled.length > 0
      ? {
          rulesLedgrDoesNotModel: {
            means:
              "Rules a law or publication sets that Ledgr doesn't apply. A household they affect gets figures that leave them out.",
            rows: notModelled,
          },
        }
      : {}),
  };
}

export const explainCalculationTool: ChatTool = {
  name: "explain_calculation",
  description:
    "Call this when the person asks how a figure is worked out, what a Ledgr term means beyond the glossary, what rule or law governs it, or whether Ledgr includes a rule. It returns up to three of the calculations Ledgr lists (what each computes, its authority, its status, how it is tested and its known gaps), Methodology page text and the rules Ledgr doesn't model. Not for the household's own amounts. Also call it, with the query \"chat privacy\", when the person asks whether the chat is private or secure, or what is sent, stored or logged: it returns Ledgr's page on that. Call it with the query \"trust the figures\" when the person asks why to trust Ledgr's figures or math, or how they are tested: it returns Ledgr's page on how it checks them. Give exactly one of id or query.",
  input,
  procedure: null,
  run: (_caller, raw) => Promise.resolve(explainCalculation(input.parse(raw))),
};
