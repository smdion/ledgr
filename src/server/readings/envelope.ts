/**
 * A reading as the chat is sent it: every figure complete (the page's display string, label,
 * meaning, basis, dollars, run time, every person's age, where it's shown), the answers it
 * weighs and what's missing. A reading's mapper builds one through `envelopeOf`.
 */
import type {
  Dollars,
  Missing,
  RunState,
} from "@/lib/pure/readings/reading-state";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatRelativeTime,
} from "@/lib/utils/format";
import { formatPercent, formatSuccessPercent } from "@/lib/utils/percent";
import type { PlanYear } from "@/lib/utils/plan-year";
import type { Meaning } from "@/server/tools/figures";
import {
  LABEL_LIMIT,
  NOTE_LIMIT,
  untrusted,
  untrustedAll,
  type Untrusted,
} from "@/server/tools/privacy";

declare const LEDGR_TEXT: unique symbol;
/** Text Ledgr wrote. Branded, so text a person typed can't pose as it. */
export type LedgrText = string & { readonly [LEDGR_TEXT]: true };

/** `text` as Ledgr's own: only for Ledgr's constants and its formatters' output. */
export function ledgr(text: string): LedgrText {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the brand marks Ledgr's own text; callers pass constants and formatter output only
  return text as LedgrText;
}

/** A figure's id within one question: f1, f2, … The gate numbers them. */
export type FigureId = `f${number}`;
export type Basis =
  "fixedReturns" | "simulation" | "recorded" | "setting" | "budget" | "general";
export type PersonAge = { person: Untrusted; age: number };
type Where = { page: LedgrText; card: LedgrText };

type Kind =
  "money" | "rate" | "year" | "age" | "count" | "date" | "yesNo" | "text";

export type Figure = {
  id: FigureId;
  /** "coastFire.stopYear": the reading's topic and the figure's name. */
  key: string;
  label: LedgrText;
  kind: Kind;
  /** Raw, for the answer check only. */
  value: number | boolean | string;
  /** Exactly as the page writes it. */
  display: LedgrText;
  means: LedgrText;
  basis: Basis;
  dollars: Dollars;
  /** What money it covers, when the reading weighs more than one scope. */
  scope?: LedgrText;
  /** A Simulation figure's run: how long ago, and when, in the household's time. */
  ran?: { ago: LedgrText; at: LedgrText };
  /** Every person's age that year, for a plan-wide year. */
  ages?: PersonAge[];
  shownOn: Where;
  calculation?: LedgrText;
};

/** One answer a reading weighs: fixed returns, the Simulation, or the only one. */
export type Answer = {
  basis: Basis;
  /** The one the page puts first. */
  leads: boolean;
  /** The reading's verdict for this answer, never the model's. */
  verdict?: LedgrText;
  figures: FigureId[];
};

export type Envelope<Topic extends string = string> = {
  topic: Topic;
  /** The plan's first year with every person's age: what "today" means. */
  asOf: { year: number; ages: PersonAge[] } | null;
  /** What money the whole reading covers. */
  scope?: LedgrText;
  /** The page's sentence: `text` as the page writes it (years without ages); each {fN} in
   *  `template` is that figure. */
  pageSays?: { text: LedgrText; template: LedgrText; figures: FigureId[] };
  answers: Answer[];
  figures: Figure[];
  missing: Missing<LedgrText>[];
  /** Engine warnings and notes: they can quote a name. */
  notes: Untrusted[];
  /** The reading's limits. */
  leavesOut: LedgrText[];
};

/** What a reading declares of each figure it can send. */
export type FigureSpec = {
  meaning: Meaning;
  basis: Basis;
  dollars?: Dollars;
  scope?: string;
};

/** A {fN} in a page sentence. */
export const FIGURE_TOKEN = /\{(f\d+)\}/g;

const agesOf = (when: PlanYear): PersonAge[] =>
  when.ages.map(({ person, age }) => ({
    person: untrusted(person, LABEL_LIMIT),
    age,
  }));

/** Only envelopes built here pass the gate as envelopes. */
const BUILT = new WeakSet<object>();

/** Whether `value` is an envelope `envelopeOf` built. */
export function isEnvelope(value: unknown): value is Envelope {
  return typeof value === "object" && value !== null && BUILT.has(value);
}

type Context = {
  shownOn: { page: string; card: string };
  /** The request's instant: a run's "ago" counts from it. */
  now: Date;
  /** The Simulation run the reading's Simulation figures come from. */
  run?: RunState;
};

/** The builder a mapper gets: each call adds one declared figure and returns its id. */
function figureBuilder<Name extends string>(
  topic: string,
  specs: Record<Name, FigureSpec>,
  { shownOn, now, run }: Context,
) {
  const where = { page: ledgr(shownOn.page), card: ledgr(shownOn.card) };
  const ran =
    run?.status === "ran"
      ? {
          ago: ledgr(formatRelativeTime(run.ranAt, now)),
          at: ledgr(formatDate(new Date(run.ranAt), "dateTime")),
        }
      : undefined;
  const figures: Figure[] = [];
  const add =
    <V extends Figure["value"]>(kind: Kind, display: (value: V) => string) =>
    (name: Name, value: V, ages?: PersonAge[]): FigureId => {
      const { meaning, basis, dollars = null, scope } = specs[name];
      const id: FigureId = `f${figures.length + 1}`;
      figures.push({
        id,
        key: `${topic}.${name}`,
        label: ledgr(meaning.label),
        kind,
        value,
        display: ledgr(display(value)),
        means: ledgr(meaning.means),
        basis,
        dollars,
        ...(scope !== undefined && { scope: ledgr(scope) }),
        ...(basis === "simulation" && ran && { ran }),
        ...(ages && { ages }),
        shownOn: where,
        ...(meaning.calculation && { calculation: ledgr(meaning.calculation) }),
      });
      return id;
    };
  const year = add<number>("year", String);
  return {
    figures,
    money: add<number>("money", (v) => formatCurrency(v)),
    /** A success rate, rounded down as every page writes it. */
    success: add<number>("rate", formatSuccessPercent),
    rate: add<number>("rate", (v) => formatPercent(v, 0)),
    year: (name: Name, when: PlanYear) => year(name, when.year, agesOf(when)),
    age: add<number>("age", String),
    count: add<number>("count", (v) => formatNumber(v)),
    /** A YYYY-MM-DD day. */
    date: add<string>("date", (v) => formatDate(v, "medium")),
    yesNo: add<boolean>("yesNo", (v) => (v ? "Yes" : "No")),
    /** Ledgr's own words for a state; never text a person typed. */
    text: add<LedgrText>("text", (v) => v),
  };
}

export type FigureBuilder<Name extends string> = ReturnType<
  typeof figureBuilder<Name>
>;

type Parts = {
  asOf: PlanYear | null;
  scope?: LedgrText;
  pageSays?: { template: LedgrText; figures: FigureId[] };
  answers: Answer[];
  missing?: Missing<LedgrText>[];
  notes?: readonly string[];
  leavesOut?: readonly LedgrText[];
};

/** `template`'s tokens, each a figure it names; throws on a token naming none, or a figure
 *  list that isn't the template's. */
function pageSaysOf(
  { template, figures }: NonNullable<Parts["pageSays"]>,
  all: readonly Figure[],
): NonNullable<Envelope["pageSays"]> {
  const byId = new Map<string, Figure>(all.map((f) => [f.id, f]));
  const cited = [...template.matchAll(FIGURE_TOKEN)].map((m) => m[1]);
  if (cited.join() !== figures.join())
    throw new Error(
      `page sentence cites ${cited.join()}, lists ${figures.join()}`,
    );
  const text = template.replace(FIGURE_TOKEN, (_, id: string) => {
    const figure = byId.get(id);
    if (!figure) throw new Error(`page sentence cites unknown ${id}`);
    return figure.display;
  });
  return { text: ledgr(text), template, figures };
}

/** One reading's envelope: `build` maps the reading onto its declared figures, its answers
 *  and what's missing. */
export function envelopeOf<Topic extends string, Name extends string>(
  topic: Topic,
  specs: Record<Name, FigureSpec>,
  context: Context,
  build: (f: FigureBuilder<Name>) => Parts,
): Envelope<Topic> {
  const f = figureBuilder(topic, specs, context);
  const { asOf, pageSays, notes = [], leavesOut = [], ...parts } = build(f);
  const envelope: Envelope<Topic> = {
    topic,
    asOf: asOf && { year: asOf.year, ages: agesOf(asOf) },
    ...(parts.scope && { scope: parts.scope }),
    ...(pageSays && { pageSays: pageSaysOf(pageSays, f.figures) }),
    answers: parts.answers,
    figures: f.figures,
    missing: parts.missing ?? [],
    notes: untrustedAll(notes, NOTE_LIMIT),
    leavesOut: [...leavesOut],
  };
  BUILT.add(envelope);
  return envelope;
}
