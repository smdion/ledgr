// Tax Buckets' bucket names and the "At Retirement" view's sentences: the page and the chat's
// reading both read them.

/** The page's buckets, in display order. */
export const BUCKET_KEYS = [
  "traditional",
  "rothIra",
  "rothEmployer",
  "brokerage",
  "hsa",
] as const;
export type BucketKey = (typeof BUCKET_KEYS)[number];

export const BUCKET_META: Record<
  BucketKey,
  { label: string; helpText?: string }
> = {
  traditional: { label: "Traditional" },
  rothIra: {
    label: "Roth IRA",
    helpText:
      "Your own contributions come out first and are always open. Converted money and growth count as locked until 59½.",
  },
  rothEmployer: {
    label: "Roth 401(k) / 403(b)",
    helpText:
      "IRS pro-rata rule: a distribution from a designated Roth 401(k)/403(b) can't cleanly isolate basis — the tax-free fraction is only realized on a full distribution.",
  },
  brokerage: { label: "Brokerage" },
  hsa: { label: "HSA" },
};

/** The "Now" view's header line. */
export const NOW_SAYS =
  "What your Retirement money holds, where, and how much is accessible penalty-free if you retire early — not a target ratio, a real liquidity check.";

/** The "At Retirement" view's header line, its empty state and its notes. */
export const AT_RETIREMENT_SAYS = {
  startsThisYear: (year: number) =>
    `Retirement starts this year (${year}): today's balances, with each account's access judged under the plan's assumptions for this year.`,
  projected: (year: number) =>
    `Projected at your household's retirement transition (${year}) — assumes contributions continue as configured. Never mixed with today's real numbers.`,
  noYear:
    "Projected at your household's retirement transition — assumes contributions continue as configured. Never mixed with today's real numbers.",
  noTransition: {
    message:
      "This plan has no retirement year ahead, so there is nothing to project.",
    hint: "Retirement has started, or the plan has no retirement age yet. The Now tab shows today's buckets.",
  },
  unmatched: (names: string) =>
    `No projected data found for: ${names} — showing today's balance unchanged rather than guessing.`,
  staleBasis: (names: string) =>
    `Roth basis for ${names} hasn't been updated since before this year — the projected total may understate what's actually accessible.`,
} as const;
