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
  formatSavingsRate,
} from "@/lib/utils/format";
import {
  formatPercent,
  formatPoints,
  formatSuccessPercent,
} from "@/lib/utils/percent";
import type { PlanYear } from "@/lib/utils/plan-year";
import type { Meaning } from "@/server/tools/figures";
import {
  LABEL_LIMIT,
  NOTE_LIMIT,
  untrusted,
  untrustedAll,
  type Untrusted,
} from "@/server/tools/privacy";
import { ledgr, type LedgrText } from "./ledgr-text";
import { PLAN_YEAR_MEANINGS } from "./meanings/plan-year";
import { SIMULATION_MEANINGS } from "./meanings/simulation";

export type { LedgrText };

/** A figure's id within one question: f1, f2, … The gate numbers them. */
export type FigureId = `f${number}`;
export type Basis =
  "fixedReturns" | "simulation" | "recorded" | "setting" | "budget" | "general";
export type PersonAge = { person: Untrusted; age: number };
/** What a figure belongs to, and its name: typed by a person, or Ledgr's own ("Joint accounts"). */
export type Of = {
  kind: "person" | "joint" | "account" | "deduction" | "employer";
  name: Untrusted | LedgrText;
};
type Where = { page: LedgrText; card: LedgrText };
type ShownOn = { page: string; card: string };
const whereOf = ({ page, card }: ShownOn): Where => ({
  page: ledgr(page),
  card: ledgr(card),
});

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
  /** Whose and which, outermost first: a person, then an account or a deduction. */
  of?: Of[];
  /** Every person's age that year, for a plan-wide year. */
  ages?: PersonAge[];
  /** Which of several like figures this is: a year, or a typed name (a budget item). */
  row?: LedgrText | Untrusted;
  shownOn: Where;
  calculation?: LedgrText;
};

/** One answer a reading weighs: fixed returns, the Simulation, or the only one. */
export type Answer = {
  basis: Basis;
  /** The page's own answer, put first; false only for a weaker answer beside it. */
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
  /** Its page and card, when not the reading's. */
  shownOn?: ShownOn;
};

/** What a call can add to one figure: the plan year's ages, its row, dollars the spec can't
 *  state (a snapshot's day). */
type FigureExtra = {
  ages?: PersonAge[];
  row?: Figure["row"];
  dollars?: Dollars;
};

/** A plan year a reading sent: every person's age, and its first figure's basis and card. */
type PlanYearSent = Pick<Figure, "basis" | "shownOn"> & { ages: PersonAge[] };

/** A {fN} in a page sentence. */
export const FIGURE_TOKEN = /\{(f\d+)\}/g;

/** `template` with each {fN} renamed by `rename`: still Ledgr's sentence. */
export const renumbered = (
  template: LedgrText,
  rename: (id: string) => string,
): LedgrText =>
  ledgr(template.replace(FIGURE_TOKEN, (_, id: string) => `{${rename(id)}}`));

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

export type EnvelopeContext = {
  shownOn: ShownOn;
  /** The request's instant: a run's "ago" counts from it. A reading with a run sends it. */
  now?: Date;
  /** The Simulation run the reading's Simulation figures come from. */
  run?: RunState;
};

/** The builder a mapper gets: each call adds one declared figure and returns its id. */
function figureBuilder<Name extends string>(
  topic: string,
  specs: Record<Name, FigureSpec>,
  { shownOn, now, run }: EnvelopeContext,
) {
  const where = whereOf(shownOn);
  const figures: Figure[] = [];
  const push = (figure: Omit<Figure, "id">): FigureId => {
    const id: FigureId = `f${figures.length + 1}`;
    figures.push({ id, ...figure });
    return id;
  };
  /** Each plan year with ages sent, once, with the basis and card of its first figure. */
  const planYears = new Map<number, PlanYearSent>();
  const remember = (year: number, sent: PlanYearSent) => {
    if (sent.ages.length > 0 && !planYears.has(year)) planYears.set(year, sent);
  };
  let of: Of[] = [];
  const add =
    <V extends Figure["value"]>(kind: Kind, display: (value: V) => string) =>
    (name: Name, value: V, extra: FigureExtra = {}): FigureId => {
      const { meaning, basis, scope, shownOn: own } = specs[name];
      const { ages, row, dollars = specs[name].dollars ?? null } = extra;
      return push({
        key: `${topic}.${name}`,
        label: ledgr(meaning.label),
        kind,
        value,
        display: ledgr(display(value)),
        means: ledgr(meaning.means),
        basis,
        dollars,
        ...(scope !== undefined && { scope: ledgr(scope) }),
        ...(of.length > 0 && { of }),
        ...(ages && { ages }),
        ...(row && { row }),
        shownOn: own ? whereOf(own) : where,
        ...(meaning.calculation && { calculation: ledgr(meaning.calculation) }),
      });
    };
  const year = add<number>("year", String);
  const money = add<number>("money", (v) => formatCurrency(v));
  return {
    figures,
    /** When a sent Simulation figure's run ran, as the pages write it: its own figure. */
    lastRun() {
      if (run?.status !== "ran" || !now) return;
      if (!figures.some((f) => f.basis === "simulation")) return;
      const { label, means } = SIMULATION_MEANINGS.lastRun;
      push({
        key: `${topic}.lastRun`,
        label: ledgr(label),
        kind: "text",
        value: run.ranAt,
        display: ledgr(formatRelativeTime(run.ranAt, now)),
        means: ledgr(means),
        basis: "simulation",
        dollars: null,
        shownOn: where,
      });
    },
    /** The plan's own year, then each person's age in every plan year sent: each a figure
     *  the model can write in its own words. */
    planYearFigures(asOf: PlanYear | null) {
      if (asOf) {
        const { label, means } = PLAN_YEAR_MEANINGS.asOf;
        const ages = agesOf(asOf);
        push({
          key: `${topic}.asOf`,
          label: ledgr(label),
          kind: "year",
          value: asOf.year,
          display: ledgr(String(asOf.year)),
          means: ledgr(means),
          basis: "general",
          dollars: null,
          ...(ages.length > 0 && { ages }),
          shownOn: where,
        });
        remember(asOf.year, { ages, basis: "general", shownOn: where });
      }
      const { label, means } = PLAN_YEAR_MEANINGS.age;
      for (const [year, { ages, basis, shownOn: on }] of planYears)
        for (const { person, age } of ages)
          push({
            key: `${topic}.age`,
            label: ledgr(label),
            kind: "age",
            value: age,
            display: ledgr(String(age)),
            means: ledgr(means),
            basis,
            dollars: null,
            of: [{ kind: "person", name: person }],
            row: ledgr(String(year)),
            shownOn: on,
          });
    },
    /** The figures `build` adds belong to `name`, inside any outer one. */
    within<T>(kind: Of["kind"], name: Of["name"], build: () => T): T {
      const outer = of;
      of = [...outer, { kind, name }];
      try {
        return build();
      } finally {
        of = outer;
      }
    },
    money,
    /** Money in `inYear`'s dollars, where the spec can't name the year. */
    moneyIn: (name: Name, value: number, inYear: number) =>
      money(name, value, { dollars: { yearOf: inYear } }),
    /** Months of spending, one decimal as the Savings page writes them. */
    months: add<number>("count", (v) => formatNumber(v, 1)),
    /** A success rate, rounded down as every page writes it. */
    success: add<number>("rate", formatSuccessPercent),
    rate: add<number>("rate", (v) => formatPercent(v, 0)),
    /** A rate the page writes to one decimal (the year box, the Taxes page). */
    rateTenths: add<number>("rate", (v) => formatPercent(v, 1)),
    /** A rate to two decimals, as Settings' return table writes it. */
    rateHundredths: add<number>("rate", (v) => formatPercent(v, 2)),
    /** A savings rate, at the decimals the Contributions page writes. */
    savingsRate: add<number>("rate", formatSavingsRate),
    /** A change as a percent with its sign, one decimal, as the Trends page writes it. */
    change: add<number>(
      "rate",
      (v) => `${v >= 0 ? "+" : ""}${formatPercent(v, 1)}`,
    ),
    /** A gap between two rates, in signed percentage points. */
    points: add<number>("rate", (v) => formatPoints(v, true)),
    /** A plan year with every person's age; `row` names which of several like years it is. */
    year: (name: Name, when: PlanYear, row?: Figure["row"]) => {
      const { basis, shownOn: own } = specs[name];
      const ages = agesOf(when);
      remember(when.year, { ages, basis, shownOn: own ? whereOf(own) : where });
      return year(name, when.year, { ages, ...(row && { row }) });
    },
    age: add<number>("age", String),
    count: add<number>("count", (v) => formatNumber(v)),
    /** A count with any decimals kept, as the page writes it (the budget's checks a month). */
    countAsSet: add<number>("count", String),
    /** A multiplier to two decimals at most, as the strategy settings write it ("1.5x"). */
    multiplier: add<number>("count", (v) => `${Math.round(v * 100) / 100}x`),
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

/** What a reading's mapper returns: everything but the figures, which the builder holds. */
export type EnvelopeParts = {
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
  { template, figures }: NonNullable<EnvelopeParts["pageSays"]>,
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
  context: EnvelopeContext,
  build: (f: FigureBuilder<Name>) => EnvelopeParts,
): Envelope<Topic> {
  const f = figureBuilder(topic, specs, context);
  const { asOf, pageSays, notes = [], leavesOut = [], ...parts } = build(f);
  f.lastRun();
  f.planYearFigures(asOf);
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
