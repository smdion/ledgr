// The Portfolio page's "?" tips, apart from the display-labels index so the other pages don't
// bundle them. The Tax Bucket table's tip reads TAX_BUCKET_DESCRIPTIONS (tax-treatments.ts).

/** The Quick Look figures' and the snapshot table's tips. */
export const PORTFOLIO_TIPS = {
  vsPeak:
    "How far the latest total is below the highest total of any snapshot.",
  sharpest:
    "The biggest change per day between two snapshots in a row. A short gap can make a small change look sharp.",
  volatility:
    "How much the total moves from one snapshot to the next. It is the standard deviation of the percent changes.",
  allTimeGrowth:
    "The change in the total from the first snapshot to the latest. Money you put in counts, not only market gains.",
  gap: "Days since the snapshot before this one.",
  unsynced:
    "You fixed a balance in this snapshot after it was pushed. Sync it to send the change to your budget app.",
} as const;
