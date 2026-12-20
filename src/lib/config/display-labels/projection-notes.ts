// The projection's notes: each reason the engine emits, worded as the sentence every surface shows.
// Runs are worded on the server, so a page's bundle holds none of these sentences.
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import type {
  ProjectionNote,
  ProjectionReason,
} from "@/lib/config/projection-notes";
import { formatPercent } from "@/lib/utils/percent";

function projectionReasonText(reason: ProjectionReason): string {
  switch (reason.kind) {
    case "part-below-zero": {
      const amount = `$${reason.amount.toFixed(2)}`;
      return `${reason.name} is saved below $0, and the other accounts of its type in the same Retirement or Portfolio group can't cover ${amount} of it, so the projection counts that ${amount} as $0.`;
    }
    case "owner-unknown":
      return `Account "${reason.account}" names an owner who isn't among the household's people. No person's age rules apply to it: early-withdrawal age, RMDs and QCDs. Its money still counts in the household's figures. Set its owner so its age rules apply.`;
    case "withdrawal-splits-missing":
      return `Percentage withdrawal mode selected but no withdrawal splits configured — each year is drawn from every account in proportion to what each can give. An admin can set the splits on ${RETIREMENT_PROFILE_PLACE}, under Taxes in Retirement.`;
    case "bracket-overlay-unset":
      return "Your saved retirement settings have no Roth bracket overlay setting, so it was read as on, as earlier versions ran it.";
    case "retired-from-the-start":
      return `Retirement year (${reason.retirementYear}) is this year or earlier — entire projection will be in decumulation.`;
    case "retirement-past-the-end":
      return `Retirement year (${reason.retirementYear}) is beyond the projection's end (${reason.projectionEndYear}) — retirement phase will never be reached.`;
    case "salary-growth-clamped":
      return `${reason.whose === "person" ? "A person's salary" : "Salary"} growth rate clamped from ${formatPercent(reason.rate, 1)} to -100%`;
    case "inflation-clamped":
      return `Inflation rate clamped from ${formatPercent(reason.rate, 1)} to ${formatPercent(reason.read)}`;
    case "spending-raise-clamped":
      return `Spending raise clamped to ${formatPercent(reason.read)}`;
    case "return-rates-missing":
      return "No return rates configured — investment growth will be 0%";
    case "contributions-all-zero":
      return "All contribution accounts have $0 contributions configured";
  }
}

/** Notes as the sentences a person reads, in their order. */
export const projectionNoteTexts = (
  notes: readonly ProjectionNote[],
): string[] =>
  notes.map((note) =>
    typeof note === "string" ? note : projectionReasonText(note),
  );

type Noted = { warnings: ProjectionNote[] };
type NotedRun = Noted & { projectionByYear: Noted[] };
/** A run or a year (each member of a union) with its notes as sentences. */
export type Worded<T> = T extends Noted
  ? Omit<T, "warnings"> & { warnings: string[] }
  : never;
/** A run with its own notes and each year's as sentences. */
export type WordedRun<Run extends NotedRun> = Omit<
  Worded<Run>,
  "projectionByYear"
> & { projectionByYear: Worded<Run["projectionByYear"][number]>[] };

const worded = (noted: Noted) => ({
  ...noted,
  warnings: projectionNoteTexts(noted.warnings),
});

/** Words a run's notes and each year's: every run a response, a page or the chat reads. */
export function wordedRun<Run extends NotedRun>(run: Run): WordedRun<Run>;
export function wordedRun(run: NotedRun) {
  return { ...worded(run), projectionByYear: run.projectionByYear.map(worded) };
}
