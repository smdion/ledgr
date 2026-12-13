/** Each person's contributions per account as the Contributions page shows them (Projected): paid
 *  through payroll and outside it, the bonus checks' part and the match. It reads the summary the
 *  savings rate reads and recomputes nothing. */
import type { AccountTypeSnapshot } from "./summary.types";
import type { ViewAwareTotals } from "./view-metrics";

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
>;

type Summary = {
  people: {
    person: { id: number; name: string };
    accountTypes: Account[];
    totals: {
      views: {
        projected: Pick<
          ViewAwareTotals,
          "totalWithoutMatch" | "totalWithMatch"
        >;
      };
    };
    /** Null when the person has no active job: the summary resolves none of their rows. */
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
    people: summary.people.map((p) => ({
      personId: p.person.id,
      name: p.person.name,
      status:
        p.result === null ? ("noActiveJob" as const) : ("counted" as const),
      accounts: p.accountTypes.map(accountOf),
      totalWithoutMatch: p.totals.views.projected.totalWithoutMatch,
      totalWithMatch: p.totals.views.projected.totalWithMatch,
    })),
    joint: {
      accounts: summary.jointAccountTypes.map(accountOf),
      totalWithoutMatch: summary.jointTotals.totalWithoutMatch,
      totalWithMatch: summary.jointTotals.totalWithMatch,
    },
    notes: summary.unknownTypeNotes,
  };
}
