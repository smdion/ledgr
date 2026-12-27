/** The chat's answer renderer: a cite ("{f4}", "{f4:short}") as its page writes it. A first
 *  mention adds the ages the answer lacks to a plan year; an amount adds its dollars when they
 *  change within a paragraph, and always its period. cite.ts checks what the model wrote. */
import type { Dollars } from "@/lib/pure/readings/reading-state";
import { formatDate } from "@/lib/utils/format";
import { planYearOf, type PlanYear } from "@/lib/utils/plan-year";
import type { Basis, Figure } from "@/server/readings/envelope";
import type { Recurrence } from "@/server/readings/envelope-types";
import { inSentence, saidNext } from "./cite-period";

/** A figure the model can cite: its page string, its page's rounding, and what its first
 *  mention adds. */
export type CitableFigure = {
  id: string;
  /** Registry key: the only thing of a figure the log gets. */
  key: string;
  display: string;
  /** What the figure means, as its page names it. */
  label: string;
  /** Whose and which, outermost first, then the row: names which of several like figures. */
  of?: string[];
  short?: string;
  /** A plan-wide year; `display` is the year or a word for it ("today"). */
  planYear?: PlanYear;
  /** One person's age in a plan year: the year's cite writes it too. */
  age?: { year: number; person: string };
  dollars?: Dollars;
  /** The time an amount is for ("a month"). */
  period?: string;
  /** How often it recurs, where it does. */
  every?: Recurrence;
  /** `period` names the year of `dollars`. */
  namesDollarYear?: true;
  /** Its page and card, when the figure names them. */
  shownOn?: { page: string; card: string };
};

/** A figure as the renderer writes it: a year with every person's age is a plan year. */
export function citable(figure: Figure): CitableFigure {
  const { id, key, label, display, dollars, period, kind, value, ages, row } =
    figure;
  const text = (name: string | { untrusted: string }) =>
    typeof name === "string" ? name : name.untrusted;
  const names = [
    ...(figure.of ?? []).map((o) => text(o.name)),
    ...(row ? [text(row)] : []),
  ];
  const planYear =
    kind === "year" && ages && ages.length > 0 && typeof value === "number"
      ? planYearOf(
          value,
          ages.map(({ person, age }) => ({ person: person.untrusted, age })),
        )
      : undefined;
  const [person] = figure.of ?? [];
  const age =
    kind === "age" && person && row && Number.isInteger(Number(text(row)))
      ? { year: Number(text(row)), person: text(person.name) }
      : undefined;
  return {
    id,
    key,
    label,
    display,
    dollars,
    ...(period && { period, every: figure.every }),
    ...(figure.namesDollarYear && { namesDollarYear: true as const }),
    shownOn: figure.shownOn,
    ...(names.length > 0 && { of: names }),
    ...(planYear && { planYear }),
    ...(age && { age }),
  };
}

/** An amount as a cite's first mention writes it: the page string, its period and its
 *  dollars. */
export const inFull = ({
  display,
  period,
  dollars,
  namesDollarYear,
}: CitableFigure): string =>
  [display, period, dollars && !namesDollarYear && dollarsOf(dollars)]
    .filter(Boolean)
    .join(" ");

/** A reading's answers by figure id; the leading one is cited first. */
export type CitableReading = {
  reading: string;
  answers: { basis: Basis; leads: boolean; figures: string[] }[];
  /** The page's sentence, figures cited as in an answer. */
  pageSays?: { template: string; figures: string[] };
  shownOn: { page: string; card: string };
};

/** What one question's answer is rendered and checked against. */
export type CiteContext = {
  figures: readonly CitableFigure[];
  readings: readonly CitableReading[];
  /** What the household typed in this thread. */
  householdText: readonly string[];
  /** This question's explain results: general rules, not the household's figures. */
  explainText: readonly string[];
};

export type Cite = {
  start: number;
  end: number;
  id: string;
  short: boolean;
  valid: boolean;
};
/** A stretch of the model's text: its own words, a cite, or a marked estimate
 *  ("[estimate: … {f2} …]", its numbers the model's own). */
export type Part =
  | { kind: "text"; start: number; end: number }
  | ({ kind: "cite" } & Cite)
  | {
      kind: "estimate";
      start: number;
      end: number;
      cites: Cite[];
      open: boolean;
    };

const CITE = /\{f(\d+)(?::(\w*))?\}/g;
const CITE_PREFIX = /^\{(?:f(?:\d+(?::\w*)?)?)?$/;
const ESTIMATE = "[estimate:";

function citeAt(m: RegExpExecArray, offset: number): Cite {
  const start = offset + m.index;
  const valid = m[2] === undefined || m[2] === "short";
  return {
    start,
    end: start + m[0].length,
    id: `f${m[1]}`,
    short: m[2] === "short",
    valid,
  };
}

/** The part starting at `i`: a cite or a marked estimate, "wait" for an unfinished one
 *  (unless `final`), or null for own text. */
function partAt(text: string, i: number, final: boolean): Part | "wait" | null {
  const rest = text.slice(i);
  if (rest.startsWith("{")) {
    const m = new RegExp(CITE.source, "y").exec(rest);
    if (m) return { kind: "cite", ...citeAt(m, i) };
    return !final && CITE_PREFIX.test(rest) ? "wait" : null;
  }
  if (!rest.startsWith("[")) return null;
  const lower = rest.toLowerCase();
  if (!lower.startsWith(ESTIMATE))
    return !final && ESTIMATE.startsWith(lower) ? "wait" : null;
  const close = rest.indexOf("]");
  if (close === -1 && !final) return "wait";
  const end = close === -1 ? text.length : i + close + 1;
  const cites = [...text.slice(i, end).matchAll(CITE)].map((m) => citeAt(m, i));
  return { kind: "estimate", start: i, end, cites, open: close === -1 };
}

/** `text` as own text, cites and marked estimates, and how much of it is whole. */
export function splitParts(
  text: string,
  final: boolean,
): { parts: Part[]; cut: number } {
  const parts: Part[] = [];
  let ownStart = 0;
  let i = 0;
  const flush = () => {
    if (i > ownStart) parts.push({ kind: "text", start: ownStart, end: i });
  };
  while (i < text.length) {
    const part = partAt(text, i, final);
    if (part === null) {
      i++;
      continue;
    }
    flush();
    if (part === "wait") return { parts, cut: i };
    parts.push(part);
    i = ownStart = part.end;
  }
  flush();
  return { parts, cut: text.length };
}

/** What one reply has already written: plan years, ages, and the dollar basis last written in
 *  the paragraph ("in today's dollars", "as recorded on Jan 15, 2025"). */
type Mentioned = {
  years: Set<number>;
  /** A person's age in a plan year, "year person", written by an age cite. */
  ages: Set<string>;
  lastDollars?: string;
  /** The page sentences' templates: a copy of one words its amounts already. */
  sentences: readonly string[];
};
const ageKey = ({ year, person }: { year: number; person: string }) =>
  `${year} ${person}`;
export const newMentioned = (sentences: readonly string[] = []): Mentioned => ({
  years: new Set(),
  ages: new Set(),
  sentences,
});

/** A paragraph break: a dollar basis is said again after one. */
const PARAGRAPH_BREAK = /\n\s*\n/;

/** The sentence's end: a stop before a space, or a line break. */
const SENTENCE_END = /[.!?]\s|\n/;

/** The ages cited after `from` in the same sentence, as age keys. Null while the sentence
 *  runs on (unless `final`): a year's cite waits for it, so nothing sent is rewritten. */
function agesLater(
  text: string,
  parts: readonly Part[],
  cut: number,
  from: number,
  byId: ReadonlyMap<string, CitableFigure>,
  final: boolean,
): Set<string> | null {
  const later = new Set<string>();
  const add = (c: Cite) => {
    const age = byId.get(c.id)?.age;
    if (age && c.valid) later.add(ageKey(age));
  };
  for (const part of parts) {
    if (part.start >= cut) break;
    if (part.end <= from) continue;
    if (part.kind === "text") {
      const own = text.slice(
        Math.max(part.start, from),
        Math.min(part.end, cut),
      );
      if (SENTENCE_END.test(own)) return later;
    } else if (part.kind === "cite") {
      if (part.start >= from) add(part);
    } else for (const c of part.cites) if (c.start >= from) add(c);
  }
  return final ? later : null;
}

/** A cite as written, or null while what follows it decides how: a plan year's ages, or
 *  an amount's period. */
function renderCite(
  text: string,
  c: Cite,
  byId: ReadonlyMap<string, CitableFigure>,
  mentioned: Mentioned,
  ahead: (from: number) => Set<string> | null,
  next: string,
  final: boolean,
): string | null {
  const figure = byId.get(c.id);
  if (!figure || !c.valid) return text.slice(c.start, c.end);
  let written = c.short && figure.short ? figure.short : figure.display;
  const { period, every } = figure;
  const copy = inSentence(text, c, next, mentioned.sentences, final);
  if (copy === "wait") return null;
  const said =
    copy || (period ? saidNext(next, { period, every }, final) : true);
  if (said === "wait") return null;
  if (!said) written = `${written} ${period}`;
  const plan = figure.planYear;
  const later =
    plan && !mentioned.years.has(plan.year) ? ahead(c.end) : new Set<string>();
  if (!later) return null;
  if (figure.age) mentioned.ages.add(ageKey(figure.age));
  if (plan && !mentioned.years.has(plan.year)) {
    mentioned.years.add(plan.year);
    // An age written before the year, or cited later in its sentence, is left off it.
    const { label } = planYearOf(
      plan.year,
      plan.ages.filter((a) => {
        const key = ageKey({ year: plan.year, ...a });
        return !mentioned.ages.has(key) && !later.has(key);
      }),
    );
    written = written === String(plan.year) ? label : `${written}, ${label}`;
  }
  // An amount's dollars are said when they change, on a repeat too: a bare amount reads as
  // the dollars just written.
  const dollars = figure.dollars && dollarsOf(figure.dollars);
  if (dollars && !figure.namesDollarYear && dollars !== mentioned.lastDollars) {
    written = `${written} ${dollars}`;
    mentioned.lastDollars = dollars;
  }
  return written;
}

function dollarsOf(dollars: NonNullable<Dollars>): string {
  if ("today" in dollars) return "in today's dollars";
  if ("yearOf" in dollars) return `in ${dollars.yearOf} dollars`;
  return `as recorded on ${formatDate(dollars.recordedOn, "medium")}`;
}

/** `text`'s parts up to `cut` as the reader sees them. `text` starts a paragraph: an answer is
 *  rendered whole, and each line of the fixed answer is a paragraph of its own. */
export function render(
  text: string,
  parts: readonly Part[],
  cut: number,
  byId: ReadonlyMap<string, CitableFigure>,
  mentioned: Mentioned = newMentioned(),
  final = true,
): string {
  const ahead = (from: number) =>
    agesLater(text, parts, cut, from, byId, final);
  const pieces: string[] = [];
  mentioned.lastDollars = undefined;
  for (const part of parts) {
    if (part.start >= cut) break;
    if (part.kind === "text") {
      const own = text.slice(part.start, Math.min(part.end, cut));
      if (PARAGRAPH_BREAK.test(own)) mentioned.lastDollars = undefined;
      pieces.push(own);
    } else if (part.kind === "cite") {
      const next = text.slice(part.end, cut);
      const written = renderCite(
        text,
        part,
        byId,
        mentioned,
        ahead,
        next,
        final,
      );
      // A cite what follows still decides isn't written; what follows waits with it.
      if (written === null) break;
      pieces.push(written);
    } else {
      const innerEnd = part.open ? part.end : part.end - 1;
      let at = part.start + ESTIMATE.length;
      let inner = "";
      for (const c of part.cites) {
        const next = text.slice(c.end, Math.min(innerEnd, cut));
        const written = renderCite(
          text,
          c,
          byId,
          mentioned,
          ahead,
          next,
          final || !part.open,
        );
        if (written === null) return pieces.join("");
        inner += text.slice(at, c.start) + written;
        at = c.end;
      }
      pieces.push(`(estimate:${inner}${text.slice(at, innerEnd)})`);
    }
  }
  return pieces.join("");
}

/** The figure ids `text` cites, each once, in order. */
export function citedIds(text: string): string[] {
  const ids = splitParts(text, true).parts.flatMap((part) =>
    part.kind === "cite"
      ? [part.id]
      : part.kind === "estimate"
        ? part.cites.map((c) => c.id)
        : [],
  );
  return [...new Set(ids)];
}
