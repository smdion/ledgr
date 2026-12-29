/** The first-run wizard's drafts and its step list. */

export interface PersonDraft {
  name: string;
  dateOfBirth: string;
  isPrimaryUser: boolean;
}

export interface JobDraft {
  personIndex: number;
  employerName: string;
  annualSalary: string;
  payPeriod: "weekly" | "biweekly" | "semimonthly" | "monthly";
}

export interface AdminDraft {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

/** What the first answer needs, then the answer. Admin comes before the household and only while
 *  the server says one is needed (signed in through Authentik, no local admin). Until that admin
 *  or a person exists, anyone who reaches /login can create the first admin, so asking later
 *  would leave it open longer; once a person exists the server refuses the step. */
export const STEPS = [
  "Welcome",
  "Admin",
  "People",
  "Income",
  "Retiring",
  "Answer",
] as const;

export type Step = (typeof STEPS)[number];
