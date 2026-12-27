/** The Contributions row for the after-tax money already in a workplace plan (the mega backdoor).
 *  Outside display-labels, whose index every page loads. */
export const AFTER_TAX_ROW_TEXT = {
  label: (employer: string) => `After-tax money in at ${employer}`,
  help: "Money you put into this employer's plan this year after tax, on top of your Traditional, Roth and catch-up money. Some plans allow it, for a mega backdoor Roth. Add up what your plan's site or pay stubs show since January 1. Leave it empty if you don't know; enter 0 for none. What's left is after your planned contributions and match through December, before any profit sharing. The limit is the IRS's for all money into the plan, or your pay there if that's less.",
  notEntered: "Not entered",
  over: (amount: string) => `${amount} over`,
  /** The room left; `counted`: the after-tax money already in is entered, so the room is less it. */
  left: (amount: string, counted: boolean) =>
    counted ? `${amount} left` : `Up to ${amount} left`,
} as const;
