/** One question's answer check, wired: what the question sent becomes the cite context, each
 *  round streams through the check, a failed answer is regenerated once, and a second failure
 *  gets the fixed answer. The log gets the outcome, the rule and figure keys only. */
import { log } from "@/lib/logger";
import { planYearOf } from "@/lib/utils/plan-year";
import type { Envelope, Figure } from "@/server/readings/envelope";
import {
  checkAnswer,
  createAnswerCheck,
  failureForLog,
  regenerateNote,
} from "./cite";
import {
  fallbackAnswer,
  type CitableFigure,
  type CitableReading,
  type CiteContext,
} from "./cite-render";
import type { QuestionFigures } from "./gate";

/** How the question's answer passed: first time, after one regeneration, or not at all. */
export type CheckOutcome = "passed" | "regenerated" | "fallback";

/** Added to an answer the model stopped at its length cap. */
export const CUT_OFF_NOTE =
  "(This answer was cut off: it reached the chat's length limit.)";

/** A figure as the renderer writes it: a plan-wide year carries its label with every age. */
function citable(figure: Figure): CitableFigure {
  const { id, key, display, dollars, kind, value, ages } = figure;
  const planYear =
    kind === "year" && ages && typeof value === "number"
      ? planYearOf(
          value,
          ages.map(({ person, age }) => ({ person: person.untrusted, age })),
        )
      : undefined;
  return { id, key, display, dollars, ...(planYear && { planYear }) };
}

/** A reading's answers and sentence, shown where the sentence's first figure is (or, with
 *  no sentence, the leading answer's). A reading with neither has nothing to cite. */
function readingOf(envelope: Envelope): CitableReading[] {
  const { pageSays } = envelope;
  const lead = envelope.answers.find((a) => a.leads) ?? envelope.answers[0];
  const shownId = pageSays?.figures[0] ?? lead?.figures[0];
  const first = envelope.figures.find((f) => f.id === shownId);
  if (!first) return [];
  return [
    {
      reading: envelope.topic,
      answers: envelope.answers.map(({ leads, figures }) => ({
        leads,
        figures,
      })),
      ...(pageSays && {
        pageSays: { template: pageSays.template, figures: pageSays.figures },
      }),
      shownOn: first.shownOn,
    },
  ];
}

/** Every text and number in a result, at any depth: an explain result's every part. */
function partsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [String(value)];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(partsOf);
}

/** What one question's answer is checked against: its figures and readings as sent, what the
 *  household typed in the thread, and its explain results. */
export function citeContext(
  table: QuestionFigures,
  householdText: readonly string[],
  explains: readonly unknown[],
): CiteContext {
  return {
    figures: [...table.byId.values()].map(citable),
    readings: table.envelopes.flatMap(readingOf),
    householdText,
    explainText: explains.flatMap(partsOf),
  };
}

/** The check across one question's rounds. `context` reads the question's figures so far. */
export function questionCheck(context: () => CiteContext) {
  let failures = 0;
  return {
    /** One round's text as it streams: what passes goes to `send`; the first failure calls
     *  `discard` and nothing more is sent. A final round is judged whole by `judge`. */
    stream(send: (text: string) => void, discard: () => void) {
      const check = createAnswerCheck(context());
      let failed = false;
      return (masked: string) => {
        if (failed) return;
        const step = check.push(masked);
        if (!step.ok) {
          failed = true;
          discard();
        } else if (step.emit) send(step.emit);
      };
    },
    /** A final round's masked text: the checked answer, a note for the one regeneration,
     *  or the fixed answer. */
    judge(
      text: string,
      cutOff: boolean,
    ): { answer: string; outcome: CheckOutcome } | { retry: string } {
      const result = checkAnswer(text, context());
      log("info", "chat_answer_check", {
        attempt: failures + 1,
        passed: result.ok,
        ...(!result.ok && failureForLog(result.failure)),
      });
      if (result.ok) {
        const answer = cutOff
          ? `${result.text}\n\n${CUT_OFF_NOTE}`
          : result.text;
        return { answer, outcome: failures === 0 ? "passed" : "regenerated" };
      }
      if (failures++ === 0)
        return {
          retry: `Ledgr's answer check (not the household): ${regenerateNote(result.failure)} Write the whole answer again.`,
        };
      return { answer: fallbackAnswer(context()), outcome: "fallback" };
    },
  };
}
