// The projection's notes: each reason the engine emits, worded as the sentence every surface shows.
// Runs are worded on the server, so a page's bundle holds none of these sentences.
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import type {
  ProjectionNote,
  ProjectionReason,
} from "@/lib/config/projection-notes";
import {
  getAccountTypeConfig,
  getDisplayConfig,
  isRothType,
  type AccountCategory,
} from "@/lib/config/account-types";
import { formatPercent } from "@/lib/utils/percent";
import { MEDICARE_SURCHARGE, REQUIRED_WITHDRAWAL } from "./plain-names";

const dollars = (amount: number) => `$${amount.toLocaleString()}`;
const wholeDollars = (amount: number) => dollars(Math.round(amount));
/** Whole percents as such; anything else to the hundredth. */
const splitPercent = (share: number) =>
  formatPercent(share, Number.isInteger(+(share * 100).toFixed(6)) ? 0 : 2);
/** Whole dollars with no thousands separator. */
const plain = (amount: number) => `$${amount.toFixed(0)}`;
const accountLabel = (category: AccountCategory) =>
  getDisplayConfig(category).displayLabel.toUpperCase();

/** An account paid from pay: its pre-tax money over a cap is taxed before it is invested. */
const lessPayTax = (category: AccountCategory) =>
  getAccountTypeConfig(category).isPayrollDeductible
    ? ", less any income tax on pre-tax pay in it"
    : "";

/** What an RMD shortfall costs and where `rest`, the money that would meet it, is held. */
const rmdShortfallRest = (
  { shortfall, penalty }: { shortfall: number; penalty: number },
  rest: string,
) =>
  `IRS penalty (25% excise tax) on the ${plain(shortfall)} shortfall would be ~${plain(penalty)}. ${rest} is held as Portfolio money, in accounts Ledgr doesn't draw for retirement — take it from there to meet the required withdrawal.`;

function projectionReasonText(reason: ProjectionReason): string {
  switch (reason.kind) {
    case "part-below-zero": {
      const amount = `$${reason.amount.toFixed(2)}`;
      return `${reason.name} is saved below $0, and the other accounts of its type in the same Retirement or Portfolio group can't cover ${amount} of it, so the projection counts that ${amount} as $0.`;
    }
    case "owner-unknown":
      return `Account "${reason.account}" names an owner who isn't among the household's people. No person's age rules apply to it: early-withdrawal age and required withdrawals (RMD). Its money still counts in the household's figures. Set its owner so its age rules apply.`;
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
    case "account-order-missing":
      return "No account order configured — contributions cannot be routed. Configure account priority in contribution settings.";
    case "contribution-tax-type-cap": {
      const [capped, other] = isRothType(reason.capped)
        ? ["Roth", "Traditional"]
        : ["Traditional", "Roth"];
      return `${capped} cap (${dollars(reason.cap)}) hit — ${dollars(reason.shifted)} shifted to ${other} in ${reason.category}`;
    }
    case "contribution-capped":
      return `${reason.category} capped at ${dollars(reason.cap)} (IRS limit: ${dollars(reason.irsLimit)})`;
    case "contribution-split-over":
      return `${reason.category}: ${dollars(reason.over)} overflow (${reason.by === "account-cap" ? "account cap" : "IRS limit"} ${dollars(reason.limit)} exceeded)`;
    case "contributions-over-irs-limit":
      return `${accountLabel(reason.category)} contributions over the IRS limit (${reason.owners.map((owner) => owner ?? "joint").join(", ")}) — they stop at the limit, so ${dollars(reason.over)} isn't saved`;
    case "contributions-over-account-cap":
      return `${accountLabel(reason.category)} contributions exceed account limit ${dollars(reason.cap)} — ${dollars(reason.over)} overflow → brokerage${lessPayTax(reason.category)}`;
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
    case "withdrawal-splits-below-zero":
      return `Withdrawal split below 0% for ${reason.of.join(", ")} counts as 0%.`;
    case "withdrawal-splits-all-zero":
      return "Withdrawal splits sum to 0%: this year is drawn from every account in proportion to what each can give.";
    case "withdrawal-splits-off-100":
      return `Withdrawal splits sum to ${splitPercent(reason.sum)}, not 100%: each account gives its split's part of the total, so the year draws its need.`;
    case "draw-unallocated": {
      const side = { roth: " Roth", traditional: " traditional" };
      return `Individual-account shortfall: $${reason.amount.toFixed(2)} of ${reason.category}${reason.side ? side[reason.side] : ""} withdrawal could not be allocated to any tracked account`;
    }
    case "rmd-short":
      return `${REQUIRED_WITHDRAWAL} shortfall: ${plain(reason.required)} of Traditional distribution still required this year but only ${plain(reason.met)} available. ${rmdShortfallRest(reason, "The rest of the balance")}`;
    case "person-rmd-short":
      return `${REQUIRED_WITHDRAWAL} shortfall: ${reason.person}'s accounts can pay ${plain(reason.met)} of the ${plain(reason.required)} Traditional distribution required this year. ${rmdShortfallRest(reason, `The rest of ${reason.person}'s balance`)}`;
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
