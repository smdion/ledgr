/** The Tax Buckets "At Retirement" reading's inputs: the "now" breakdown and the fixed-return
 *  run, composed by atRetirementView, and the "now" view's notes. */
import { taxBucketsAtRetirementReadingOf } from "@/lib/pure/accounts/tax-buckets/at-retirement-reading";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import {
  atRetirementInputs,
  atRetirementView,
} from "@/server/services/tax/tax-buckets-at-retirement";

type Ctx = Parameters<typeof atRetirementInputs>[0];

/** With no selection, the active profiles: the rows the page's resolved profile ids name. */
export async function taxBucketsAtRetirementReading(
  ctx: Ctx,
  selection?: ProfileSelection,
) {
  const [now, run] = await atRetirementInputs(ctx, selection);
  return taxBucketsAtRetirementReadingOf({
    ...atRetirementView(now, run),
    notConfigured: ("notConfigured" in run && run.notConfigured) || null,
    hasSnapshot: now.hasSnapshot,
    people: run.result ? run.perPersonSettings : [],
    notes: [...now.unknownTypeNotes, ...now.ownerNotes, ...now.basisNotes],
  });
}
