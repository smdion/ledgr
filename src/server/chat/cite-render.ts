/** The chat's answer renderer. The model cites a figure by id ("{f4}", "{f4:short}");
 *  this writes it as its page does, and its first mention adds every person's age to a
 *  plan year and the dollars to an amount. cite.ts checks what the model wrote itself. */
import type { Dollars } from "@/lib/pure/readings/reading-state";
import { formatDate } from "@/lib/utils/format";
import { planYearOf, type PlanYear } from "@/lib/utils/plan-year";
import type { Figure } from "@/server/readings/envelope";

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
  dollars?: Dollars;
};

/** A figure as the renderer writes it: a year with every person's age is a plan year. */
export function citable(figure: Figure): CitableFigure {
  const { id, key, label, display, dollars, kind, value, ages, row } = figure;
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
  return {
    id,
    key,
    label,
    display,
    dollars,
    ...(names.length > 0 && { of: names }),
    ...(planYear && { planYear }),
  };
}

/** An amount as a cite's first mention writes it: the page string and its dollars. */
export const withDollars = (
  { display, dollars }: CitableFigure,
  written = display,
): string => (dollars ? `${written} ${dollarsOf(dollars)}` : written);

/** A reading's answers by figure id; the leading one is cited first. */
export type CitableReading = {
  reading: string;
  answers: { leads: boolean; figures: string[] }[];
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

/** Which plan years and amounts one reply has already written. */
type Mentioned = { years: Set<number>; amounts: Set<string> };

function renderCite(
  text: string,
  c: Cite,
  byId: ReadonlyMap<string, CitableFigure>,
  mentioned: Mentioned,
): string {
  const figure = byId.get(c.id);
  if (!figure || !c.valid) return text.slice(c.start, c.end);
  let written = c.short && figure.short ? figure.short : figure.display;
  const plan = figure.planYear;
  if (plan && !mentioned.years.has(plan.year)) {
    mentioned.years.add(plan.year);
    written =
      written === String(plan.year) ? plan.label : `${written}, ${plan.label}`;
  }
  if (figure.dollars && !mentioned.amounts.has(figure.id)) {
    mentioned.amounts.add(figure.id);
    written = withDollars(figure, written);
  }
  return written;
}

function dollarsOf(dollars: NonNullable<Dollars>): string {
  if ("today" in dollars) return "in today's dollars";
  if ("yearOf" in dollars) return `in ${dollars.yearOf} dollars`;
  return `as recorded on ${formatDate(dollars.recordedOn, "medium")}`;
}

/** `text`'s parts up to `cut` as the reader sees them. */
export function render(
  text: string,
  parts: readonly Part[],
  cut: number,
  byId: ReadonlyMap<string, CitableFigure>,
  mentioned: Mentioned = { years: new Set(), amounts: new Set() },
): string {
  const pieces: string[] = [];
  for (const part of parts) {
    if (part.start >= cut) break;
    if (part.kind === "text")
      pieces.push(text.slice(part.start, Math.min(part.end, cut)));
    else if (part.kind === "cite")
      pieces.push(renderCite(text, part, byId, mentioned));
    else {
      const innerEnd = part.open ? part.end : part.end - 1;
      let at = part.start + ESTIMATE.length;
      let inner = "";
      for (const c of part.cites) {
        inner += text.slice(at, c.start) + renderCite(text, c, byId, mentioned);
        at = c.end;
      }
      pieces.push(`(estimate:${inner}${text.slice(at, innerEnd)})`);
    }
  }
  return pieces.join("");
}

/** The most figures the fallback lists for one reading; it counts the rest. */
const FALLBACK_FIGURES = 6;

const FALLBACK_INTRO =
  "I couldn't check my answer against Ledgr's figures, so here is what Ledgr shows:";

/** The answer sent when a regenerated answer fails the check too: each reading's own
 *  sentence, or when it has none its leading answer's figures with their labels, each with
 *  where it is shown. Never a number the model wrote. */
export function fallbackAnswer(context: CiteContext): string {
  const byId = new Map(context.figures.map((f) => [f.id, f]));
  const mentioned: Mentioned = { years: new Set(), amounts: new Set() };
  const say = (template: string) =>
    render(
      template,
      splitParts(template, true).parts,
      template.length,
      byId,
      mentioned,
    );
  const sentences = context.readings.flatMap((r) => {
    const { page, card } = r.shownOn;
    const where = `(${page === card ? page : `${page}, ${card}`})`;
    if (r.pageSays) return [`${say(r.pageSays.template)} ${where}`];
    // No page sentence: the leading answer's figures, as their cites write them.
    const lines = r.answers
      .filter((a) => a.leads)
      .flatMap((a) => a.figures)
      .flatMap((id) => {
        // A fallback never throws: an id the context lacks is left out.
        const figure = byId.get(id);
        if (!figure) return [];
        const which = figure.of ? ` (${figure.of.join(", ")})` : "";
        return [`${figure.label}${which}: ${say(`{${id}}`)} ${where}`];
      });
    const more = lines.length - FALLBACK_FIGURES;
    return more > 0
      ? [...lines.slice(0, FALLBACK_FIGURES), `and ${more} more on ${page}`]
      : lines;
  });
  if (sentences.length === 0)
    return "I couldn't check my answer against Ledgr's figures, and Ledgr has no figure to show instead.";
  return [FALLBACK_INTRO, ...sentences].join("\n\n");
}
