/** One month ("YYYY-MM") of the budget app's own budget: what each category was given, in dollars. */
export type MonthBudget = {
  month: string;
  categories: {
    id: string;
    name: string;
    groupName: string;
    budgeted: number;
  }[];
};
