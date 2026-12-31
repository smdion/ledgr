/** One kind of a Retirement Profile's Changes by year as the page edits them: the saved rows until
 *  the first edit, then the edited ones. An edit belongs to the profile it was made on. */
import { useState } from "react";
import { skipToken } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";

export function useSavedChanges<Row>(
  overrideType: "accumulation" | "decumulation",
  profileId: number | null,
) {
  const { data } = trpc.retirement.projectionOverrides.get.useQuery(
    profileId === null ? skipToken : { overrideType, profileId },
  );
  const [editedOf, setEditedOf] = useState<ReadonlyMap<number, Row[]>>(
    new Map(),
  );
  const [none] = useState<Row[]>([]);
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the server's rows, as this kind's save checked them
  const saved = data as Row[] | undefined;
  const edited = profileId === null ? undefined : editedOf.get(profileId);

  /** The first edit starts from the saved rows, and a second one in the same tick from the
   *  first's. A save replaces the profile's whole set, so nothing is edited before its saved
   *  rows are in: the edit would delete them. */
  const setRows = (updater: React.SetStateAction<Row[]>) => {
    if (profileId === null) return;
    setEditedOf((last) => {
      const rows = last.get(profileId) ?? saved;
      if (rows === undefined) return last;
      return new Map(last).set(
        profileId,
        updater instanceof Function ? updater(rows) : updater,
      );
    });
  };
  return {
    rows: edited ?? saved ?? none,
    isEdited: edited !== undefined,
    setRows,
  };
}
