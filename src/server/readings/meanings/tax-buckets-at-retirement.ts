/** What each figure of the Tax Buckets "At Retirement" reading means, in the page's words. */
import type { Meaning } from "@/server/tools/figures";

const AT = "at the household's retirement transition, if the plan is followed";
const ACCESS =
  "with no early-withdrawal penalty (tax can still apply; a conversion still in its waiting period locks the money behind it)";
const NOT_DEFLATED = "Not deflated.";

/** One amount's meaning, and its pair's: the same label, not deflated. */
const amount = (label: string, means: string) => ({
  deflated: { label, means, calculation: "RET-28" },
  nominal: { label, means: `${means} ${NOT_DEFLATED}`, calculation: "RET-28" },
});

const total = amount(
  "Total across these buckets",
  `Every Retirement account's projected balance ${AT}, added up.`,
);
const accessible = amount(
  "Accessible at retirement",
  `The part of the total that can be taken out ${AT}, ${ACCESS}.`,
);
const locked = amount(
  "Locked",
  `The part of the total an early withdrawal ${AT} would pay a penalty on.`,
);
const bucket = amount(
  "Bucket balance",
  `One tax bucket's projected balance ${AT}; its row names the bucket.`,
);
const bucketAccessible = amount(
  "Bucket accessible at retirement",
  `The part of one bucket that can be taken out ${AT}, ${ACCESS}.`,
);
const bucketLocked = amount(
  "Bucket locked",
  `The part of one bucket an early withdrawal ${AT} would pay a penalty on.`,
);
const bucketExcluded = amount(
  "Bucket not in the split",
  "The part of one bucket in accounts with no single owner among the household's people, left out of its accessible and locked split.",
);

export const TAX_BUCKETS_AT_RETIREMENT_MEANINGS = {
  transitionYear: {
    label: "Retirement transition year",
    means:
      "The year the view projects to: the last working year's close, or this year when retirement starts this year.",
    calculation: "RET-28",
  },
  total: total.deflated,
  totalNominal: total.nominal,
  accessible: accessible.deflated,
  accessibleNominal: accessible.nominal,
  locked: locked.deflated,
  lockedNominal: locked.nominal,
  bucket: bucket.deflated,
  bucketNominal: bucket.nominal,
  bucketAccessible: bucketAccessible.deflated,
  bucketAccessibleNominal: bucketAccessible.nominal,
  bucketLocked: bucketLocked.deflated,
  bucketLockedNominal: bucketLocked.nominal,
  bucketExcluded: bucketExcluded.deflated,
  bucketExcludedNominal: bucketExcluded.nominal,
} satisfies Record<string, Meaning>;
