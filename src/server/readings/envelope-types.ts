/** The shapes of a reading as the chat is sent it: its figures, answers and envelope. */
import type { Dollars, Missing } from "@/lib/pure/readings/reading-state";
import type { Untrusted } from "@/server/tools/privacy";
import type { LedgrText } from "./ledgr-text";

/** A figure's id within its envelope (f1, f2, …): how an answer and the page's sentence name it.
 *  The model is never sent one. */
export type FigureId = `f${number}`;
export type Basis =
  "fixedReturns" | "simulation" | "recorded" | "setting" | "budget" | "general";
export type PersonAge = { person: Untrusted; age: number };
/** What a figure belongs to, and its name: typed by a person, or Ledgr's own ("Joint accounts"). */
export type Of = {
  kind: "person" | "joint" | "account" | "deduction" | "employer";
  name: Untrusted | LedgrText;
};
export type Where = { page: LedgrText; card: LedgrText };
export type ShownOn = { page: string; card: string };
export type Kind =
  "money" | "rate" | "year" | "age" | "count" | "date" | "yesNo" | "text";
export type Recurrence = "month" | "year" | "paycheck";
/** When an amount is for, in words. One that recurs says how often; a past amount's words can
 *  name the year its dollars are of ("in 2025"). */
export type Period =
  | string
  | { every: Recurrence; said?: string }
  | { said: string; namesDollarYear: true };

export type Figure = {
  id: FigureId;
  /** "coastFire.stopYear": the reading's topic and the figure's name. */
  key: string;
  label: LedgrText;
  kind: Kind;
  /** Raw; the model is sent `display`. */
  value: number | boolean | string;
  /** Exactly as the page writes it. */
  display: LedgrText;
  means: LedgrText;
  basis: Basis;
  dollars: Dollars;
  /** When an amount is for ("a month"); without it, `dollars` says the day recorded. */
  period?: LedgrText;
  /** How often an amount recurs, where it does. */
  every?: Recurrence;
  /** `period` names the year of `dollars`, so the dollars aren't written again. */
  namesDollarYear?: true;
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
