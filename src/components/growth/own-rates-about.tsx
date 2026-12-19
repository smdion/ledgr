import { OWN_RATES_TEXT } from "@/lib/config/display-labels/growth";
import type { PickOwnRates } from "@/lib/config/growth-model.schema";
import { PublishedSource } from "./published-source";

/** What the Money Guy pick grows at: its yearly rates and their source, what its mix alone would
 *  grow at, and where the swings come from. */
export function OwnRatesAbout({
  ownRates,
  typedTable,
}: {
  ownRates: PickOwnRates;
  /** The household typed a growth rate table, which this pick doesn't read. */
  typedTable: boolean;
}) {
  const { today, source, onForecasts } = ownRates;
  return (
    <div className="text-secondary mb-2 max-w-3xl space-y-1 text-xs">
      <p>
        {OWN_RATES_TEXT.rule(ownRates)}
        {today && ` ${OWN_RATES_TEXT.today(today)}`}
      </p>
      {today?.mixRates && (
        <p>{OWN_RATES_TEXT.compared(today, today.mixRates, onForecasts)}</p>
      )}
      <p>
        {OWN_RATES_TEXT.swings}
        {typedTable && ` ${OWN_RATES_TEXT.typedTable}`}
      </p>
      <PublishedSource source={source} />
    </div>
  );
}
