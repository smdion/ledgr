"use client";

/** What a restore or import does to the household's data: the tables it
 *  empties, the saved values it leaves to be set again and the links it
 *  cleared. */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import {
  fixOf,
  problemText,
  restoredTitle,
  stepText,
  type StoredProblem,
} from "@/lib/config/stored-problems";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { FixPlace } from "@/components/ui/stored-values-notice";

/** Warns that a restore would empty tables the backup predates. */
export function DataLossWarning({
  tables,
}: {
  tables: { tableName: string; currentRows: number }[] | undefined;
}) {
  if (!tables || tables.length === 0) return null;
  return (
    <Callout
      tone="warn"
      title="This backup is older than some of your data."
      className="mb-3"
    >
      <p className="my-1">
        These tables will be emptied, and synced history can&rsquo;t be fetched
        again:
      </p>
      <ul className="list-disc pl-4">
        {tables.map((t) => (
          <li key={t.tableName}>
            {t.tableName.replace(/_/g, " ")} ({t.currentRows.toLocaleString()}{" "}
            {t.currentRows === 1 ? "row" : "rows"})
          </li>
        ))}
      </ul>
    </Callout>
  );
}

/** The links to rows the backup lacks that a restore or import cleared. */
type RestoreNotes = Pick<RouterOutputs["version"]["restore"], "linkNotes">;

/** What the Versions page shows once a backup has gone in: the links it cleared, and the saved
 *  values its plan can't use. `take` keeps them, `dismiss` clears them. `take` also redraws the
 *  layout: it sends the server's time zone, which the backup can change, to every page. */
export function useRestoreNotes() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [taken, setTaken] = useState<RestoreNotes | null>(null);
  const problems = trpc.version.listStoredProblems.useQuery(undefined, {
    enabled: taken !== null,
  });
  return {
    shown: {
      linkNotes: taken?.linkNotes ?? [],
      problems: (taken && problems.data) ?? [],
    },
    take: ({ linkNotes }: RestoreNotes) => {
      setTaken({ linkNotes });
      void utils.version.listStoredProblems.invalidate();
      router.refresh();
    },
    dismiss: () => setTaken(null),
  };
}

const rowCount = (rows: number) => `${rows} ${rows === 1 ? "row" : "rows"}`;

/** The saved values the restored plan can't use, each with where it is set again. */
function SettingsToFix({ problems }: { problems: readonly StoredProblem[] }) {
  const [only, ...more] = problems;
  if (!only) return null;
  if (more.length === 0)
    return (
      <p>
        {problemText(only)} The plan&rsquo;s pages wait until you{" "}
        {fixOf(only).step} <FixPlace problem={only} admin />.
      </p>
    );
  return (
    <>
      <p>The plan&rsquo;s pages wait until each is set again:</p>
      <ul className="my-1 list-disc pl-4">
        {problems.map((problem) => (
          <li key={`${problem.record}|${problem.problem}`}>
            {problemText(problem)} {stepText(problem, true)}{" "}
            <FixPlace problem={problem} admin />.
          </li>
        ))}
      </ul>
    </>
  );
}

/** What the last restore or import needs from an admin, and the links it cleared. */
export function RestoredNotes({
  notes: { problems, linkNotes },
  onDismiss,
}: {
  notes: ReturnType<typeof useRestoreNotes>["shown"];
  onDismiss: () => void;
}) {
  if (problems.length + linkNotes.length === 0) return null;
  return (
    <Callout
      tone="warn"
      className="mb-4"
      title={problems.length > 0 ? restoredTitle(problems.length) : undefined}
    >
      <div className="flex justify-end">
        <Button variant="ghost" size="xs" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
      <SettingsToFix problems={problems} />
      {linkNotes.length > 0 && (
        <>
          <p className="mt-2 mb-1 font-medium">
            The backup linked to rows it doesn&rsquo;t hold. These links were
            cleared, as deleting those rows would have:
          </p>
          <ul className="list-disc pl-4">
            {linkNotes.map((n) => (
              <li key={`${n.table}.${n.column}`}>
                {n.table.replace(/_/g, " ")}, {n.column.replace(/_/g, " ")} (
                {rowCount(n.rows)})
              </li>
            ))}
          </ul>
        </>
      )}
    </Callout>
  );
}
