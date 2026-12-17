"use client";

/** Settings → People: who files this year's one-person return (Single, HOH, QSS) of a household of
 *  two or more people. */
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
  const status = data?.filingStatus;
  if (!status || people.length < 2 || filingRules(status).peopleOnReturn === 2)
    return null;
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
