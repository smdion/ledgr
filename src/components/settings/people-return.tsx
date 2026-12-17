"use client";

/** Settings → People: who files a one-person return (Single, HOH, QSS), this year's or the active
 *  Retirement Profile's, of a household of two or more people. */
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { FormSelect } from "@/components/forms";
import { filingRules } from "@/lib/config/filing-status";
import {
  RETURN_FILER_LABEL,
  RETURN_FILER_TITLE,
} from "@/lib/config/display-labels";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";

type Person = {
  id: number;
  name: string;
  isPrimaryUser: boolean;
  spousePersonId: number | null;
};

export function PeopleReturnSetup({ people }: { people: readonly Person[] }) {
  const user = useUser();
  const utils = trpc.useUtils();
  const { data } = trpc.people.getReturnSetup.useQuery();
  // Who files feeds this year's taxes and the projection.
  const filerMut = trpc.people.setReturnFiler.useMutation({
    onSuccess: () => utils.invalidate(),
  });
  if (!data || people.length < 2) return null;
  // This year's taxes read this year's status; the projection reads the Retirement Profile's.
  const onePerson = [data.filingStatus, data.profileFilingStatus].some(
    (status) => status !== null && filingRules(status).peopleOnReturn === 1,
  );
  if (!onePerson) return null;
  const filerId = data.filerId ?? getPrimaryPerson(people)?.id;
  if (!isAdmin(user))
    return (
      <p className="text-sm" title={RETURN_FILER_TITLE}>
        {RETURN_FILER_LABEL}: {people.find((p) => p.id === filerId)?.name}
      </p>
    );
  return (
    <label className="flex items-center gap-2 text-sm">
      {RETURN_FILER_LABEL}
      <FormSelect
        title={RETURN_FILER_TITLE}
        value={filerId ?? ""}
        disabled={filerMut.isPending}
        onChange={(e) => filerMut.mutate({ personId: Number(e.target.value) })}
      >
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </FormSelect>
    </label>
  );
}
