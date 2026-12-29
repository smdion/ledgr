"use client";

/**
 * What the Profiles Retirement tab shows while no retirement settings are
 * saved: the first save, which starts the first Retirement Profile.
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { SettingsLink } from "@/components/ui/settings-link";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import {
  FIRST_RETIREMENT_VALUES,
  FirstRetirementFields,
  firstRetirementComplete,
  firstRetirementProblem,
  useFirstRetirementSave,
} from "./first-retirement-settings";

export function RetirementSetup() {
  const admin = isAdmin(useUser());
  const people = trpc.people.list.useQuery();

  if (queryPending(people)) {
    return (
      <QueryBoundary
        query={people}
        what="people"
        fallback={<Skeleton className="h-8 w-1/3" />}
      />
    );
  }
  const primary = getPrimaryPerson(people.data ?? []);

  return (
    <div className="max-w-md space-y-3 py-6 md:col-span-2">
      <p className="text-muted">No retirement settings.</p>
      {!primary ? (
        <p className="text-faint text-sm">
          Add your people first, in{" "}
          <SettingsLink tab="general" section="people" />.
        </p>
      ) : admin ? (
        <FirstSettingsForm personId={primary.id} name={primary.name} />
      ) : (
        <p className="text-faint text-sm">An admin can set them up.</p>
      )}
    </div>
  );
}

function FirstSettingsForm({
  personId,
  name,
}: {
  personId: number;
  name: string;
}) {
  const [values, setValues] = useState(FIRST_RETIREMENT_VALUES);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const utils = trpc.useUtils();
  const saveFirstRetirement = useFirstRetirementSave();

  const save = async () => {
    const found = firstRetirementProblem(values);
    setProblem(found);
    if (found) return;
    setSaving(true);
    try {
      await saveFirstRetirement(personId, values);
    } catch {
      // The app's failed-save toast says why.
    }
    setSaving(false);
    // All of it: the save also makes the new profile the active one.
    await utils.invalidate();
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FirstRetirementFields
        values={values}
        setValues={setValues}
        primaryName={name}
      />
      <FormError message={problem} />
      <Button
        type="submit"
        size="sm"
        disabled={!firstRetirementComplete(values) || saving}
      >
        Create retirement settings
      </Button>
    </form>
  );
}
