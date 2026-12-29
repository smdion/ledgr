// The Portfolio page's "?" tips, apart from the display-labels index so the other pages don't
// bundle them. The Tax Bucket table's tip reads TAX_BUCKET_DESCRIPTIONS (tax-treatments.ts).

/** The Quick Look figures' and the snapshot table's tips. */
export const PORTFOLIO_TIPS = {
  vsPeak:
    "How far the latest total is below the highest total of any snapshot.",
  yearGain:
    "This year's gain or loss on all accounts, from the Performance page. Money you put in or took out doesn't count.",
  gap: "Days since the snapshot before this one.",
  unsynced:
    "You fixed a balance in this snapshot after it was pushed. Sync it to send the change to your budget app.",
} as const;
