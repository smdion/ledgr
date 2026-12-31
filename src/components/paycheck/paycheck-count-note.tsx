"use client";

/** The note on a year with an unusual number of checks, and for an admin the pick of its count. */
import { trpc } from "@/lib/trpc";
import { Callout } from "@/components/ui/callout";
import { FieldRow } from "@/components/ui/field-row";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PAYCHECK_COUNT_TEXT as TEXT } from "@/lib/config/display-labels/pay-help";
import {
  saysPaidEarly,
  type YearPaycheckCount,
} from "@/lib/pure/paycheck/year-paycheck-count";
import { formatDate } from "@/lib/utils/format";

function noteTitle({ year, count, usual, january }: YearPaycheckCount) {
  if (count !== usual) return TEXT.unusual(count, year, usual);
  return january?.year === year
    ? TEXT.paidEarly(count, year)
    : TEXT.mayBeEarly(year + 1);
}

export function PaycheckCountNote({
  jobId,
  checks,
  canPick,
}: {
  jobId: number;
  checks: YearPaycheckCount;
  /** The household's setup, so an admin's (jobs.setFirstCheckEarly). */
  canPick: boolean;
}) {
  const { firstPayday, lastPayday, knownPayday, january } = checks;
  return (
    <Callout tone="info" title={noteTitle(checks)}>
      <p>
        {TEXT.paydays(
          formatDate(firstPayday, "monthDay"),
          formatDate(lastPayday, "monthDay"),
          knownPayday && formatDate(knownPayday, "medium"),
        )}
      </p>
      {canPick && january && (
        <CountPicker jobId={jobId} checks={checks} january={january} />
      )}
    </Callout>
  );
}

function CountPicker({
  jobId,
  checks,
  january,
}: {
  jobId: number;
  checks: YearPaycheckCount;
  january: NonNullable<YearPaycheckCount["january"]>;
}) {
  const utils = trpc.useUtils();
  // The count is in every page's figures.
  const save = trpc.jobs.setFirstCheckEarly.useMutation({
    onSuccess: () => utils.invalidate(),
  });
  const { year, count, usual } = checks;
  return (
    <FieldRow
      className="mt-2"
      label={TEXT.picker(year)}
      hint={
        january.year === year
          ? TEXT.pickThisYear(usual, year)
          : TEXT.pickNextYear(usual, year)
      }
    >
      <SegmentedControl
        ariaLabel={TEXT.picker(year)}
        value={january.answered ? count : null}
        options={[usual, usual + 1].map((n) => ({
          value: n,
          label: String(n),
        }))}
        onChange={(picked) =>
          save.mutate({
            id: jobId,
            year: january.year,
            early: saysPaidEarly(checks, january, picked),
          })
        }
        disabled={save.isPending}
      />
    </FieldRow>
  );
}
