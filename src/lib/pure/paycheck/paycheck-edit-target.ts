/**
 * Where a Paycheck page edit saves, for both the write and its label (docs/DESIGN.md "Profiles
 * and Plans"): profile fields to the active profile of their kind, lines to the job, setup to the
 * household. Read-only for a viewer or while the padlock is locked.
 */

export type PaycheckFieldKind =
  /** A field of the job's Salary Profile entry. */
  | "salary"
  /** A contribution account's amount/method/auto-max/from-bonus, or a deduction amount. */
  | "contribution"
  /** A deduction / other-pay line's name or tax treatment, or adding one. */
  | "line"
  /** Employer, title, contribution accounts, links, removing rows. */
  | "setup";

type PaycheckEditTarget =
  | { target: "salaryProfile"; label: string }
  | { target: "contributionProfile"; label: string }
  | { target: "setup"; label: string }
  | { target: "readOnly"; label: string };

export type PaycheckEditContext = {
  locked: boolean;
  /** An admin. */
  canEdit: boolean;
  salaryProfileName: string | null;
  contributionProfileName: string | null;
};

export function resolvePaycheckEditTarget(
  kind: PaycheckFieldKind,
  ctx: PaycheckEditContext,
): PaycheckEditTarget {
  if (ctx.locked || !ctx.canEdit)
    return { target: "readOnly", label: "View only" };
  if (kind === "setup" || kind === "line")
    return { target: "setup", label: "Your setup — every profile" };
  if (kind === "salary")
    return ctx.salaryProfileName == null
      ? { target: "readOnly", label: "No active Salary Profile" }
      : {
          target: "salaryProfile",
          label: `Saves to Salary Profile “${ctx.salaryProfileName}”`,
        };
  return ctx.contributionProfileName == null
    ? { target: "readOnly", label: "No active Contribution Profile" }
    : {
        target: "contributionProfile",
        label: `Saves to Contribution Profile “${ctx.contributionProfileName}”`,
      };
}
