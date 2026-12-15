/** The chat's answer renderer: a cite ("{f4}", "{f4:short}") as its page writes it. A first
 *  mention adds the ages the answer lacks to a plan year, and the dollars to an amount (a
 *  snapshot's day when it changes). cite.ts checks what the model wrote itself. */
import type { Dollars } from "@/lib/pure/readings/reading-state";
import { formatDate } from "@/lib/utils/format";
import { planYearOf, type PlanYear } from "@/lib/utils/plan-year";
import { FIGURE_TOKEN, type Figure } from "@/server/readings/envelope";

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
  /** Its page and card, when the figure names them. */
  shownOn?: { page: string; card: string };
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
    shownOn: figure.shownOn,
    ...(names.length > 0 && { of: names }),
    ...(planYear && { planYear }),
    ...(age && { age }),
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

/** What one reply has already written: plan years, amounts by figure id, the snapshot day last written. */
type Mentioned = {
  years: Set<number>;
  /** A person's age in a plan year, "year person", written by an age cite. */
  ages: Set<string>;
  amounts: Set<string>;
  /** The snapshot day written last. */
  lastDay?: string;
};
const ageKey = ({ year, person }: { year: number; person: string }) =>
  `${year} ${person}`;
const newMentioned = (): Mentioned => ({
  years: new Set(),
  ages: new Set(),
  amounts: new Set(),
});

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
  if (figure.age) mentioned.ages.add(ageKey(figure.age));
  if (plan && !mentioned.years.has(plan.year)) {
    mentioned.years.add(plan.year);
    // An age already written is left off the year.
    const { label } = planYearOf(
      plan.year,
      plan.ages.filter(
        (a) => !mentioned.ages.has(ageKey({ year: plan.year, ...a })),
      ),
    );
    written = written === String(plan.year) ? label : `${written}, ${label}`;
  }
  const { dollars } = figure;
  // A snapshot's day is said when it changes, on a repeat too: a bare amount reads as the
  // day just written.
  const day =
    dollars && "recordedOn" in dollars ? dollars.recordedOn : undefined;
  const first = !mentioned.amounts.has(figure.id);
  mentioned.amounts.add(figure.id);
  if (day ? day !== mentioned.lastDay : dollars && first)
    written = withDollars(figure, written);
  if (day) mentioned.lastDay = day;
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
  mentioned: Mentioned = newMentioned(),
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

const whereOf = ({ page, card }: { page: string; card: string }) =>
  `(${page === card ? page : `${page}, ${card}`})`;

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

/** Every figure id one call of a reading sent. */
const idsOf = (r: CitableReading) =>
  new Set([
    ...(r.pageSays?.figures ?? []),
    ...r.answers.flatMap((a) => a.figures),
  ]);

/** The answer when a regenerated answer fails too: each call the failed answer cited (citing
 *  none, every call), its sentence first, then each figure cited (or its lead's) with label
 *  and card. A sentence or figure already written is left out. Never the model's numbers. */
export function fallbackAnswer(
  context: CiteContext,
  cited: readonly string[] = [],
): string {
  const byId = new Map(context.figures.map((f) => [f.id, f]));
  const mentioned = newMentioned();
  const say = (template: string) =>
    render(
      template,
      splitParts(template, true).parts,
      template.length,
      byId,
      mentioned,
    );
  // What a sentence or figure says before its first mention adds ages or dollars.
  const written = new Set<string>();
  const firstTime = (plain: string) => {
    if (written.has(plain)) return false;
    written.add(plain);
    return true;
  };
  const calls = context.readings.map((r) => ({ r, ids: idsOf(r) }));
  const asked = calls.filter(({ ids }) => cited.some((id) => ids.has(id)));
  const shown = asked.length > 0 ? asked : calls;
  const sentences = shown.flatMap(({ r, ids }) => {
    const sentence = r.pageSays;
    const shownAs = (id: string) => byId.get(id)?.display ?? id;
    // A call is what it says: its sentence, or with none its figures.
    const plain = sentence
      ? sentence.template.replace(FIGURE_TOKEN, (_, id: string) => shownAs(id))
      : [...ids].map((id) => `${byId.get(id)?.key} ${shownAs(id)}`).join("|");
    const head =
      sentence && firstTime(`${plain} ${whereOf(r.shownOn)}`)
        ? [`${say(sentence.template)} ${whereOf(r.shownOn)}`]
        : [];
    const inSentence = new Set(sentence?.figures);
    const lead = r.answers.filter((a) => a.leads).flatMap((a) => a.figures);
    // With no sentence, a call sharing its reading with another listed one leads with
    // its own first figure, so each cited figure says which call it is from.
    const named =
      !sentence && shown.filter((c) => c.r.reading === r.reading).length > 1
        ? lead.slice(0, 1).filter((id) => !cited.includes(id))
        : [];
    const listed =
      asked.length > 0
        ? [
            ...named,
            ...cited.filter((id) => ids.has(id) && !inSentence.has(id)),
          ]
        : sentence
          ? []
          : lead;
    const figures = listed.flatMap((id) => {
      // A fallback never throws: an id the context lacks is left out.
      const figure = byId.get(id);
      if (!figure) return [];
      const which = figure.of ? ` (${figure.of.join(", ")})` : "";
      const where = whereOf(figure.shownOn ?? r.shownOn);
      // Keyed by its call: the same figure in another year's call is new.
      const said = `${figure.key}${which} ${figure.display} ${where}`;
      return firstTime(`${r.reading} ${plain} ${said}`)
        ? [{ figure, which, where }]
        : [];
    });
    // Only the lines it sends are rendered, so `mentioned` holds only what is written.
    const lines = figures
      .slice(0, FALLBACK_FIGURES)
      .map(
        ({ figure, which, where }) =>
          `${figure.label}${which}: ${say(`{${figure.id}}`)} ${where}`,
      );
    const more = figures.length - FALLBACK_FIGURES;
    return more > 0
      ? [...head, ...lines, `and ${more} more on ${r.shownOn.page}`]
      : [...head, ...lines];
  });
  if (sentences.length === 0)
    return "I couldn't check my answer against Ledgr's figures, and Ledgr has no figure to show instead.";
  return [FALLBACK_INTRO, ...sentences].join("\n\n");
}
