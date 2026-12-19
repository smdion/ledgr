import { BUILT_IN_MIX_TEXT } from "@/lib/config/display-labels/growth";
import type { SystemGlidePath } from "@/lib/config/growth-model.schema";
import type { MixSource } from "@/lib/config/published-mix";
import { PublishedSource } from "./published-source";

/** What a built-in mix is based on: its published source and where Ledgr's limit applies, or that it
 *  is the household's own version (`source` null). `shownFor`: whose line the table shows. */
export function BuiltInMixAbout({
  source,
  limitedAges,
  shownFor,
}: {
  source: MixSource | null;
  limitedAges: SystemGlidePath["limitedAges"];
  shownFor?: string;
}) {
  if (source === null)
    return (
      <p className="text-caption text-muted">{BUILT_IN_MIX_TEXT.ownVersion}</p>
    );
  return (
    <div className="mb-1 max-w-3xl space-y-1">
      <PublishedSource source={source} />
      {limitedAges && (
        <p className="text-caption text-muted">
          {BUILT_IN_MIX_TEXT.limited(limitedAges)}
        </p>
      )}
      {shownFor && <p className="text-caption text-muted">{shownFor}</p>}
    </div>
  );
}
