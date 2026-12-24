/** Each person's contributions per account as the Contributions page shows them (Projected), and
 *  their pay and saved in every view, which the savings rate's per-person rate reads. It reads the
 *  summary the savings rate reads and recomputes nothing. */
import { safeDivide } from "@/lib/utils/math";
import { cardsIn } from "./ended-job-money";
import type { AccountTypeSnapshot } from "./summary.types";
import type { ViewAwareTotals } from "./view-metrics";
import type { ViewMode } from "./view-mode";

type PersonTotals = Pick<
  ViewAwareTotals,
  | "compensation"
  | "retirementWithoutMatch"
  | "retirementWithMatch"
  | "portfolioWithoutMatch"
  | "portfolioWithMatch"
>;

/** One person's pay and saved in one view, by group, joint accounts left out. */
export const personSavedIn = (v: PersonTotals) => ({
  pay: v.compensation,
  retirement: {
    withoutMatch: v.retirementWithoutMatch,
    withMatch: v.retirementWithMatch,
  },
  portfolio: {
    withoutMatch: v.portfolioWithoutMatch,
    withMatch: v.portfolioWithMatch,
  },
});

export type PersonSaved = ReturnType<typeof personSavedIn>;

/** One person's pay and saved in each view. */
function personSavedOf({ views }: { views: Record<ViewMode, PersonTotals> }) {
  return {
    projected: personSavedIn(views.projected),
    blended: personSavedIn(views.blended),
    ytd: personSavedIn(views.ytd),
  };
}

/** A person's own savings rate in one view at the switches: saved ÷ pay, 0 with no pay. */
export function personSavingsRate(
  saved: PersonSaved,
  switches: { excludeMatch: boolean; includePortfolio: boolean },
) {
  const side = switches.excludeMatch ? "withoutMatch" : "withMatch";
  const portfolio = switches.includePortfolio ? saved.portfolio[side] : 0;
  const total = saved.retirement[side] + portfolio;
  return safeDivide(total, saved.pay, 0);
}

type Account = Pick<
  AccountTypeSnapshot,
  | "accountType"
  | "categoryKey"
  | "parentCategory"
  | "employeeContrib"
  | "employerMatch"
  | "payrollDeductedContrib"
  | "nonPayrollContrib"
  | "bonusContrib"
  | "endedJob"
>;

type Summary = {
  people: {
    person: { id: number; name: string };
    accountTypes: Account[];
    totals: {
      views: Record<
        ViewMode,
        PersonTotals &
          Pick<ViewAwareTotals, "totalWithoutMatch" | "totalWithMatch">
      >;
    };
    /** Null when the person has no current job with pay: only their own rows can have cards. */
    result: unknown;
  }[];
  jointAccountTypes: Account[];
  jointTotals: { totalWithoutMatch: number; totalWithMatch: number };
  /** The summary's notes: rows it counts as $0 or leaves out. */
  unknownTypeNotes: string[];
};

/** One account group's figures, as its Contributions card shows them. */
function accountOf(a: Account) {
  return {
    /** The card's label: an account type's, or the linked Performance account's name. */
    label: a.accountType,
    accountType: a.categoryKey,
    parentCategory: a.parentCategory,
    employee: a.employeeContrib,
    throughPayroll: a.payrollDeductedContrib,
    outsidePayroll: a.nonPayrollContrib,
    fromBonus: a.bonusContrib,
    employerMatch: a.employerMatch,
  };
}

export type ContributionsReading = ReturnType<typeof contributionsReadingOf>;

export function contributionsReadingOf(summary: Summary) {
  return {
    people: summary.people.map((p) => {
      const accounts = cardsIn(p.accountTypes, "projected").map(accountOf);
      return {
        personId: p.person.id,
        name: p.person.name,
        status:
          p.result === null && accounts.length === 0
            ? ("noActiveJob" as const)
            : ("counted" as const),
        accounts,
        totalWithoutMatch: p.totals.views.projected.totalWithoutMatch,
        totalWithMatch: p.totals.views.projected.totalWithMatch,
        views: personSavedOf(p.totals),
      };
    }),
    joint: {
      accounts: summary.jointAccountTypes.map(accountOf),
      totalWithoutMatch: summary.jointTotals.totalWithoutMatch,
      totalWithMatch: summary.jointTotals.totalWithMatch,
    },
    notes: summary.unknownTypeNotes,
  };
}
