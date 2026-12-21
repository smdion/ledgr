"use client";

/** Taxes page: one line per person with a second current job, naming the jobs counted beside the
 *  one Paycheck shows. */
import type { RouterOutputs } from "@/lib/trpc";

type SummaryPerson =
  RouterOutputs["paycheck"]["computeSummary"]["people"][number];

export function OtherJobsNotes({
  people,
}: {
  people: readonly SummaryPerson[];
}) {
  return people.flatMap((d) =>
    "otherCurrentJobs" in d && d.otherCurrentJobs.length > 0
      ? [
          <p key={`jobs-${d.person.id}`} className="text-faint pt-1 text-xs">
            {d.person.name}&apos;s pay from {d.otherCurrentJobs.join(", ")}{" "}
            counts here too, beside {d.job.employerName}&apos;s. If one of them
            has ended, give it an end date under Historical → Jobs.
          </p>,
        ]
      : [],
  );
}
