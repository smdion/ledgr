/** New Snapshot's question about an account it adds: had before the snapshot's year, or opened in it.
 *  Nothing is chosen for you. */
import { FormField, FormSelect } from "@/components/forms";
import { YEAR_START_QUESTION } from "@/lib/config/performance-help";
import type { YearStartAnswer } from "@/components/portfolio/snapshot-draft";

export function YearStartField({
  year,
  answer,
  setAnswer,
}: {
  year: number;
  /** One given for another year doesn't count: the date changed since. */
  answer: YearStartAnswer | undefined;
  setAnswer: (answer: YearStartAnswer | undefined) => void;
}) {
  const chosen =
    answer?.year !== year ? "" : answer.opened ? "opened" : "before";
  return (
    <FormField label={YEAR_START_QUESTION.ask}>
      <FormSelect
        value={chosen}
        onChange={(e) =>
          setAnswer(
            e.target.value === ""
              ? undefined
              : { year, opened: e.target.value === "opened" },
          )
        }
      >
        <option value="">Choose…</option>
        <option value="before">{YEAR_START_QUESTION.hadBefore(year)}</option>
        <option value="opened">{YEAR_START_QUESTION.opened(year)}</option>
      </FormSelect>
    </FormField>
  );
}
