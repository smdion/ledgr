// The projection's notes: each reason the engine emits, worded as the sentence every surface shows.
// Runs are worded on the server, so a page's bundle holds none of these sentences.
import type {
  ProjectionNote,
  ProjectionReason,
} from "@/lib/config/projection-notes";
import {
  getDisplayConfig,
  type AccountCategory,
} from "@/lib/config/account-types";
import { formatList } from "@/lib/utils/format-list";
import { formatPercent } from "@/lib/utils/percent";
import { MEDICARE_SURCHARGE } from "./plain-names";

const dollars = (amount: number) => `$${amount.toLocaleString()}`;
const wholeDollars = (amount: number) => dollars(Math.round(amount));
/** Whole percents as such; anything else to the hundredth. */
const splitPercent = (share: number) =>
  formatPercent(share, Number.isInteger(+(share * 100).toFixed(6)) ? 0 : 2);
const accountLabel = (category: AccountCategory) =>
  getDisplayConfig(category).displayLabel.toUpperCase();

/** What the year's splits add up to and how it reads them, naming any counted as 0%. */
function splitsText({
  sum,
  belowZero,
}: Extract<ProjectionReason, { kind: "withdrawal-splits-off" }>): string {
  const names = formatList(
    belowZero.map((category) => getDisplayConfig(category).displayLabel),
  );
  const why = `${belowZero.length === 1 ? "its split is" : "their splits are"} below 0%`;
  if (sum === 1)
    return `100% only with ${names} counted as 0%, because ${why}.`;
  const counted = names && `, with ${names} counted as 0% because ${why}`;
  return sum === 0
    ? `0%${counted}: this year is drawn from every account in proportion to what each can give.`
    : `${splitPercent(sum)}, not 100%${counted}: each account gives its part of that total, so the year still draws what it needs.`;
}

function projectionReasonText(reason: ProjectionReason): string {
  switch (reason.kind) {
    case "part-below-zero": {
      const amount = `$${reason.amount.toFixed(2)}`;
      return `${reason.name} is saved below $0, and the other accounts of its type in the same Retirement or Portfolio group can't cover ${amount} of it, so the projection counts that ${amount} as $0.`;
    }
    case "owner-unknown":
      return `Account "${reason.account}" names an owner who isn't among the household's people. No person's age rules apply to it: early-withdrawal age and required withdrawals (RMD). Its money still counts in the household's figures. Set its owner so its age rules apply.`;
    case "retired-from-the-start":
      return `Retirement year (${reason.retirementYear}) is this year or earlier — entire projection will be in decumulation.`;
    case "retirement-past-the-end":
      return `Retirement year (${reason.retirementYear}) is beyond the projection's end (${reason.projectionEndYear}) — retirement phase will never be reached.`;
    case "salary-growth-clamped":
      return `${reason.whose === "person" ? "A person's salary" : "Salary"} growth rate clamped from ${formatPercent(reason.rate, 1)} to -100%`;
    case "spending-raise-clamped":
      return `Spending raise clamped to ${formatPercent(reason.read)}`;
    case "contributions-over-irs-limit":
      return `${accountLabel(reason.category)} contributions over the IRS limit (${reason.owners.map((owner) => owner ?? "joint").join(", ")}) — they stop at the limit, so ${dollars(reason.over)} isn't saved`;
    case "paycheck-missing":
      return `${reason.year}: ${reason.person ? `${reason.person}'s pay` : "Pay"} has no paycheck to figure its take-home from, so it counts as $0 brought home. Its W-4 status has no withholding table, or there is no pay today. An admin can add the table in Settings → Reference Data. Or add the pay in Profiles → Salary.`;
    case "saving-skipped":
      return `${reason.year}: ${wholeDollars(reason.amount)} of saving skipped: the pay left after spending doesn't cover it, and a working year draws for spending only.`;
    case "brokerage-goal-short":
      return `Brokerage goal "${reason.goal}" ${reason.partFunded ? "part-funded" : "unfunded"} — insufficient balance`;
    case "traditional-cap-unmet":
      return `Traditional withdrawal cap hit — ${dollars(reason.unmet)} unmet from ${reason.category}`;
    case "withdrawal-capped":
      return `${reason.category} withdrawal capped at ${dollars(reason.cap)} — ${dollars(reason.remaining)} shifts to next account`;
    case "past-bracket-target":
      return `${wholeDollars(reason.amount)} went past your bracket target, because the other accounts couldn't cover the year's spending.`;
    case "withdrawal-splits-off":
      return `Withdrawal splits add up to ${splitsText(reason)}`;
    case "draw-unallocated": {
      const side = { roth: " Roth", traditional: " traditional" };
      return `Individual-account shortfall: $${reason.amount.toFixed(2)} of ${reason.category}${reason.side ? side[reason.side] : ""} withdrawal could not be allocated to any tracked account`;
    }
    case "rmd-owner-missing":
      return "A Traditional account has no owner — its required withdrawal (RMD) is counted with the primary person's. Give it an owner so the required withdrawal falls on the right person.";
    case "roth-conversion-tax-unpaid":
      return `Roth conversion: ${wholeDollars(reason.converted)} converted, of the ${wholeDollars(reason.fits)} that fits this year. Its tax is paid only from Retirement brokerage money, and there isn't enough.`;
    case "irmaa-conversion-over-cliff":
      return `${MEDICARE_SURCHARGE}: the ${reason.magiYear} Roth conversion of ${wholeDollars(reason.conversion)} pushed ${reason.magiYear} income for this limit (MAGI) over the ${dollars(reason.cliff)} cliff — adding about ${wholeDollars(reason.surcharge)}/yr to each person's surcharge`;
    case "irmaa-part-split-missing":
      return `${MEDICARE_SURCHARGE}: the tier for ${reason.magiYear} income has no Part B/Part D split, so the full surcharge is charged for ${reason.people === 1 ? "the person" : `the ${reason.people} people`} not on Part D`;
    case "irmaa-from-working-year":
      return `${MEDICARE_SURCHARGE} in ${reason.year}: ${wholeDollars(reason.surcharge)}, from ${reason.magiYear} working-year income (${wholeDollars(reason.magi)} for this limit, MAGI). Stopping work is a life-changing event: file Form SSA-44 and Social Security can use your lower income instead.`;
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
