/** The chat's fixed answer when a regenerated answer fails the check too: Ledgr's own page
 *  sentences and figures, each written by the same renderer as a cited answer. */
import { ANSWER_NAMES } from "@/lib/config/display-labels/retirement-projection";
import { FIGURE_TOKEN } from "@/server/readings/envelope";
import {
  newMentioned,
  render,
  splitParts,
  type CitableReading,
  type CiteContext,
} from "./cite-render";

/** The most figures the fallback lists for one reading; it counts the rest. */
const FALLBACK_FIGURES = 6;

const FALLBACK_INTRO =
  "I couldn't check my answer against Ledgr's figures, so here is what Ledgr shows:";

const whereOf = ({ page, card }: { page: string; card: string }) =>
  `(${page === card ? page : `${page}, ${card}`})`;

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
  const mentioned = newMentioned(
    context.readings.flatMap((r) => r.pageSays?.template ?? []),
  );
  const say = (template: string) =>
    render(
      template,
      splitParts(template, true).parts,
      template.length,
      byId,
      mentioned,
    );
  // What a sentence or figure says before the renderer adds ages or dollars.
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
    // A call that weighs more than one answer names each figure's, as its card does.
    const weighs = new Set(r.answers.map((a) => a.basis)).size > 1;
    const answerOf = (id: string) => {
      const basis = r.answers.find((a) => a.figures.includes(id))?.basis;
      return weighs && basis ? ANSWER_NAMES[basis] : undefined;
    };
    const figures = listed.flatMap((id) => {
      // A fallback never throws: an id the context lacks is left out.
      const figure = byId.get(id);
      if (!figure) return [];
      const answer = answerOf(id);
      const names = [...(figure.of ?? []), ...(answer ? [answer] : [])];
      const which = names.length > 0 ? ` (${names.join(", ")})` : "";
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
