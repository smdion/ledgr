/**
 * The one door from a tool's result to the model. An envelope's Ledgr text passes as written;
 * only the text a person typed is masked. Figures are numbered across the question (f1, f2, …)
 * into its figure table. A tool not yet on an envelope goes out `shareable`.
 */
import {
  isEnvelope,
  renumbered,
  type Envelope,
  type Figure,
  type FigureId,
  type PersonAge,
} from "@/server/readings/envelope";
import {
  maskNumbers,
  shareable,
  typedForModel,
  type Untrusted,
} from "@/server/tools/privacy";
import { citable, inFull } from "./cite-render";

/** Every figure one question has sent, by its id, and the envelopes as sent. */
export type QuestionFigures = {
  byId: Map<FigureId, Figure>;
  envelopes: Envelope[];
};

/** An empty figure table for one question. */
export const questionFigures = (): QuestionFigures => ({
  byId: new Map(),
  envelopes: [],
});

const masked = ({ untrusted }: Untrusted): Untrusted => ({
  untrusted: maskNumbers(untrusted),
});
const maskedAges = (ages: PersonAge[]) =>
  ages.map(({ person, age }) => ({ person: masked(person), age }));

/** Envelopes `gated` returned: only these get the model's view. */
const SENT = new WeakSet<object>();

/** `envelope` numbered on from the question's last figure, its typed text masked again. */
function gatedEnvelope(envelope: Envelope, table: QuestionFigures): Envelope {
  const start = table.byId.size;
  const count = envelope.figures.length;
  const shift = (id: string): FigureId => {
    const n = Number(id.slice(1));
    if (!(n >= 1 && n <= count)) throw new Error(`no figure ${id} to number`);
    return `f${start + n}`;
  };
  const figures = envelope.figures.map((figure) => ({
    ...figure,
    id: shift(figure.id),
    ...(figure.ages && { ages: maskedAges(figure.ages) }),
    ...(figure.of && {
      of: figure.of.map(({ kind, name }) => ({
        kind,
        name: typeof name === "string" ? name : masked(name),
      })),
    }),
    ...(figure.row !== undefined &&
      typeof figure.row === "object" && { row: masked(figure.row) }),
  }));
  for (const figure of figures) table.byId.set(figure.id, figure);
  const { pageSays } = envelope;
  const sent: Envelope = {
    ...envelope,
    asOf: envelope.asOf && {
      year: envelope.asOf.year,
      ages: maskedAges(envelope.asOf.ages),
    },
    ...(pageSays && {
      pageSays: {
        text: pageSays.text,
        template: renumbered(pageSays.template, shift),
        figures: pageSays.figures.map(shift),
      },
    }),
    answers: envelope.answers.map((a) => ({
      ...a,
      figures: a.figures.map(shift),
    })),
    figures,
    notes: envelope.notes.map(masked),
  };
  table.envelopes.push(sent);
  SENT.add(sent);
  return sent;
}

const wasSent = (value: unknown): value is Envelope =>
  typeof value === "object" && value !== null && SENT.has(value);

/** What the model reads of a gated result: each figure as its cite writes it, its unit in
 *  one place, no raw value, the plan's own year only as its figure, and typed text under
 *  its `typed…` key. The check keeps the figure as sent. */
export function forModel(content: unknown): unknown {
  if (!wasSent(content)) return content;
  const { asOf: _asOf, ...envelope } = content;
  return typedForModel({
    ...envelope,
    figures: content.figures.map((figure) => {
      const {
        value: _value,
        dollars: _dollars,
        period: _period,
        every: _every,
        namesDollarYear: _namesDollarYear,
        ...rest
      } = figure;
      return { ...rest, display: inFull(citable(figure)) };
    }),
  });
}

/** A tool result as it may leave for the model; call it in the question's call order. */
export function gated(content: unknown, table: QuestionFigures): unknown {
  return isEnvelope(content)
    ? gatedEnvelope(content, table)
    : shareable(content);
}
