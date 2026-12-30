/** explain_ledgr: how Ledgr works, by topic: calculation (register rows,
 *  Methodology), privacy (Help's chat security page) and trust (its figure
 *  checks page), from gen-chat-docs.ts's extract. Every result is general. */
import { z } from "zod/v4";
import { CALCULATION_ALIASES } from "./explain-aliases";
import docs from "./generated/chat-docs.json";
import type { ChatTool } from "./registry";

const MAX_ROWS = 3;
const MAX_EXCERPTS = 2;
const MAX_EXCERPT_CHARS = 1500;
const MAX_NOT_MODELLED = 5;
const MAX_TERMS = 3;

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

/** The glossary's lines ("- Term: meaning") whose term holds a word of `words`. */
const termsFor = (words: readonly string[]) =>
  best(
    docs.glossary.split("\n").filter((line) => line.startsWith("- ")),
    (line) => score(words, line.split(": ")[0] ?? ""),
    MAX_TERMS,
  ).map((line) => line.slice(2));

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

const TOPICS = ["calculation", "privacy", "trust"] as const;

const input = z.strictObject({
  topic: z
    .enum(TOPICS)
    .describe(
      "calculation: how a figure is worked out, or a rule, term, tax or law (Social Security, a trust account and the SECURE Act are calculation). privacy: only whether this chat is private or secure, and what it sends, stores and logs. trust: only why to trust Ledgr's figures, and how Ledgr checks them.",
    ),
  query: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe(
      'For calculation only: a figure\'s label, a term or a calculation id, such as "Spending raise" or "SIM-09". Leave it out for privacy and trust.',
    ),
});

/** The marking on every result: it describes how Ledgr works, never the
 *  household's own figures, so any number in it is a general one. */
const GENERAL = { basis: "general" as const };

/** Help's security page, whole: never cut to the excerpt cap. */
function securityPage() {
  return {
    found: true as const,
    topic: "privacy" as const,
    ...GENERAL,
    about:
      "Ledgr's Help page on what the chat sends, stores and logs, and what it does not protect. Say only what it says, and add no claim about Anthropic beyond it. Never answer with a bare yes: say what is sent and to whom, and give what is not protected. Say only that the API key is stored encrypted, never that questions or data are.",
    chatSecurity: docs.security,
  };
}

/** Help's page on how Ledgr checks its figures, whole. */
function figureChecksPage() {
  return {
    found: true as const,
    topic: "trust" as const,
    ...GENERAL,
    about:
      "Ledgr's Help page on how its figures are checked: what is tested against outside sources, what is Ledgr's own rule, what is tested only against Ledgr itself, what is left out, and that its figures are forecasts. Give the counts that are known to fail with the counts that pass. Say only what it says; for one figure, call again with topic calculation and its label.",
    figureChecks: docs.figureChecks,
  };
}

/** The rows, Methodology text and unmodelled rules a query names;
 *  `found: false` names what was tried. */
function calculationAnswer(query: string | undefined) {
  if (query === undefined)
    return {
      found: false as const,
      topic: "calculation" as const,
      ...GENERAL,
      tried: "",
      hint: "The calculation topic needs a query: the figure's label, a term or a calculation id.",
    };
  const byCalculationId = /^[A-Z]+-\d+$/.test(query)
    ? byId.get(query)
    : undefined;
  const rows = byCalculationId ? [byCalculationId] : rowsFor(query);
  const words = wordsOf(
    byCalculationId ? rows.map((row) => row.computes).join(" ") : query,
  );
  const notModelled = byCalculationId
    ? []
    : best(
        docs.calculations.notModelled,
        (r) => score(words, `${r.rule} ${r.affects}`),
        MAX_NOT_MODELLED,
      );
  const methodology = excerptsFor(words);
  const terms = byCalculationId ? [] : termsFor(words);
  if (
    !rows.length &&
    !notModelled.length &&
    !methodology.length &&
    !terms.length
  )
    return {
      found: false as const,
      topic: "calculation" as const,
      ...GENERAL,
      tried: query,
      hint: "Try the figure's label, or a calculation id.",
    };
  return {
    found: true as const,
    topic: "calculation" as const,
    ...GENERAL,
    about:
      "How Ledgr computes this in general. The household's own figures come from the other tools; none are here. A row's status rates its source: Verified means the rule was checked against that source, not that Ledgr's code is right. Its tests say how the code is tested.",
    ...(terms.length > 0 && { terms }),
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

/** The answer for one topic. Privacy and trust send their page whole. */
export function explainLedgr(given: z.output<typeof input>) {
  if (given.topic === "privacy") return securityPage();
  if (given.topic === "trust") return figureChecksPage();
  return calculationAnswer(given.query);
}

export const explainLedgrTool: ChatTool = {
  name: "explain_ledgr",
  description:
    "Call this to say how Ledgr works, never for the household's own amounts. Everything it returns is general, marked basis general. Topic calculation: how a figure is worked out, what a Ledgr term means, what rule or law governs it, or whether Ledgr includes a rule; give a query, the figure's label, a term or a calculation id. It returns up to three of Ledgr's terms and three of the calculations Ledgr lists (what each computes, its authority, its status, how it is tested and its known gaps), Methodology page text and the rules Ledgr doesn't model. Topic privacy: whether the chat is private or secure, or what is sent, stored or logged; it returns Ledgr's whole page on that. Answer from the parts the question asks about, in a few points, and name the Help page for the rest. Topic trust: why to trust Ledgr's figures or math, or how they are tested; it returns Ledgr's page on how it checks them.",
  input,
  procedure: null,
  run: (_caller, raw) => Promise.resolve(explainLedgr(input.parse(raw))),
};
