/** What each figure of the Tax Buckets "Now" reading means, in the page's words. */
import type { Meaning } from "@/server/tools/figures";

const NOW = "in the latest snapshot";
const ACCESS =
  "with no early-withdrawal penalty if taken out today (tax can still apply; a conversion still in its waiting period locks the money behind it)";

const amount = (label: string, means: string): Meaning => ({
  label,
  means,
  calculation: "RET-27",
});

export const TAX_BUCKETS_MEANINGS = {
  total: amount(
    "Total across these buckets",
    `Every Retirement account's balance ${NOW}, added up.`,
  ),
  accessible: amount(
    "Accessible now",
    `The part of the total that can be taken out ${ACCESS}.`,
  ),
  locked: amount(
    "Locked",
    "The part of the total an early withdrawal today would pay a penalty on.",
  ),
  bucket: amount(
    "Bucket balance",
    `One tax bucket's balance ${NOW}; its row names the bucket.`,
  ),
  bucketAccessible: amount(
    "Bucket accessible now",
    `The part of one bucket that can be taken out ${ACCESS}.`,
  ),
  bucketLocked: amount(
    "Bucket locked",
    "The part of one bucket an early withdrawal today would pay a penalty on.",
  ),
  bucketExcluded: amount(
    "Bucket not in the split",
    "The part of one bucket in accounts with no single owner among the household's people, left out of its accessible and locked split.",
  ),
} satisfies Record<string, Meaning>;
