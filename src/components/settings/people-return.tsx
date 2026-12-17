"use client";

/** Settings → People's Tax return section, for a household of two or more people: who files a
 *  one-person return (Single, HOH, QSS), this year's or the active Retirement Profile's, and a
 *  note when this year's joint return has no spouse pair chosen. */
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin, canTakeStep } from "@/lib/context/user-context";
import { FormSelect } from "@/components/forms";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { filingRules, spousePair } from "@/lib/config/filing-status";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import {
  RETURN_FILER_LABEL,
  RETURN_FILER_TITLE,
  RETURN_SETUP_NOTHING_TO_SET,
  chooseSpousesHint,
} from "@/lib/config/display-labels";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { SettingsQueryBoundary, queryPending } from "./settings-query-boundary";

type Person = {
  id: number;
  name: string;
  isPrimaryUser: boolean;
  spousePersonId: number | null;
};

export function PeopleReturnSetup({ people }: { people: readonly Person[] }) {
  const user = useUser();
  const utils = trpc.useUtils();
  const query = trpc.people.getReturnSetup.useQuery();
  // Who files feeds this year's taxes and the projection.
  const filerMut = trpc.people.setReturnFiler.useMutation({
    onSuccess: () => utils.invalidate(),
  });
  const { data } = query;
  if (queryPending(query) || !data)
    return <SettingsQueryBoundary query={query} />;
  // This year's taxes read this year's status; the projection reads the Retirement Profile's.
  const onePerson = [data.filingStatus, data.profileFilingStatus].some(
    (status) => status !== null && filingRules(status).peopleOnReturn === 1,
  );
  const filerId = data.filerId ?? getPrimaryPerson(people)?.id;
  const unchosen = spousesUnchosen(data.filingStatus, people);
  if (!onePerson && !unchosen)
    return <p className="text-muted text-sm">{RETURN_SETUP_NOTHING_TO_SET}</p>;
  return (
    <>
      {unchosen && (
        <StoredDataNotes notes={[chooseSpousesHint(canTakeStep(user))]} />
      )}
      {onePerson && !isAdmin(user) && (
        <p className="text-sm" title={RETURN_FILER_TITLE}>
          {RETURN_FILER_LABEL}: {people.find((p) => p.id === filerId)?.name}
        </p>
      )}
      {onePerson && isAdmin(user) && (
        <label className="flex items-center gap-2 text-sm">
          {RETURN_FILER_LABEL}
          <FormSelect
            title={RETURN_FILER_TITLE}
            value={filerId ?? ""}
            disabled={filerMut.isPending}
            onChange={(e) =>
              filerMut.mutate({ personId: Number(e.target.value) })
            }
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </FormSelect>
        </label>
      )}
    </>
  );
}

/** This year's joint return of three or more people with no spouse pair chosen. */
function spousesUnchosen(
  status: ReturnFilingStatus | null,
  people: readonly Person[],
): boolean {
  if (status === null || filingRules(status).peopleOnReturn !== 2) return false;
  const link = (p: Person) => ({ id: p.id, spouseId: p.spousePersonId });
  return people.length >= 3 && spousePair(status, people, link) === null;
}
