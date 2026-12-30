export type OverrideType =
  | "contribution_rate"
  | "lump_sum"
  | "salary_change"
  | "budget_change"
  | "roth_conversion"
  | "routing"
  | "reset";

export const OVERRIDE_OPTIONS: {
  key: OverrideType;
  label: string;
  description: string;
  icon: string;
  phase: "any" | "pre" | "post";
}[] = [
  {
    key: "contribution_rate",
    label: "Retirement Contribution Cap",
    description:
      "The most of your pay to save for retirement (Portfolio savings come on top)",
    icon: "📈",
    phase: "pre",
  },
  {
    key: "lump_sum",
    label: "Lump Sum",
    description: "One-time money added to an account",
    icon: "💰",
    phase: "any",
  },
  {
    key: "salary_change",
    label: "Contribution / Salary",
    description: "Switch contribution profile or change salary",
    icon: "💼",
    phase: "pre",
  },
  {
    key: "budget_change",
    label: "Budget Change",
    description: "Change the Retirement budget",
    icon: "🏠",
    phase: "post",
  },
  {
    key: "roth_conversion",
    label: "Roth Conversion",
    description: "Set conversion target bracket",
    icon: "🔄",
    phase: "post",
  },
  {
    key: "routing",
    label: "Account Routing",
    description: "How contributions are split, or withdrawals are routed",
    icon: "🔀",
    phase: "post",
  },
  {
    key: "reset",
    label: "Back to profile settings",
    description: "Back to your active profiles' settings from a year on",
    icon: "↩️",
    phase: "any",
  },
];
