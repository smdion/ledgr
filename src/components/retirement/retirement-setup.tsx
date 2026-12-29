"use client";

/**
 * What the Profiles Retirement tab shows while no retirement settings are
 * saved: the first save, which starts the first Retirement Profile.
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/forms/form-field";
import { FormInput } from "@/components/forms/form-input";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { SettingsLink } from "@/components/ui/settings-link";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { DEFAULT_INFLATION_RATE, DEFAULT_RETURN_RATE } from "@/lib/constants";
import { SOCIAL_SECURITY_AMOUNT_LABEL } from "@/lib/config/display-labels/retirement-projection";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { decimalToWhole, wholeToDecimal } from "./sections/helpers";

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
        <FirstSettingsForm personId={primary.id} />
      ) : (
        <p className="text-faint text-sm">An admin can set them up.</p>
      )}
    </div>
  );
}

const FIELDS = [
  { key: "retirementAge", label: "Retirement age" },
  { key: "endAge", label: "Projection through age" },
  { key: "inflation", label: "Inflation (%)" },
  {
    key: "socialSecurityPia",
    label: `Social Security: ${SOCIAL_SECURITY_AMOUNT_LABEL}`,
  },
] as const;

function FirstSettingsForm({ personId }: { personId: number }) {
  const [values, setValues] = useState({
    retirementAge: "",
    endAge: "",
    inflation: decimalToWhole(String(DEFAULT_INFLATION_RATE)),
    socialSecurityPia: "",
  });
  const utils = trpc.useUtils();
  const create = trpc.retirement.retirementSettings.upsert.useMutation({
    // All of it: the save also makes the new profile the active one.
    onSuccess: () => utils.invalidate(),
  });
  const annualInflation = wholeToDecimal(values.inflation);
  const complete =
    values.retirementAge !== "" &&
    values.endAge !== "" &&
    annualInflation !== null;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (complete)
          create.mutate({
            personId,
            retirementAge: Number(values.retirementAge),
            endAge: Number(values.endAge),
            // Every row stores one; no projection reads it (growth comes from
            // the profile's growth model).
            returnAfterRetirement: String(DEFAULT_RETURN_RATE),
            annualInflation,
            // Blank is left out: the saver's row stores no amount ("Not entered"). A typed 0 is sent.
            socialSecurityPia: values.socialSecurityPia || undefined,
          });
      }}
    >
      {FIELDS.map(({ key, label }) => (
        <FormField key={key} label={label}>
          <FormInput
            type="number"
            step="any"
            value={values[key]}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
          />
        </FormField>
      ))}
      <p className="text-faint text-sm">
        Everyone starts with these ages and inflation. The Social Security
        amount is yours only. Your statement at ssa.gov shows it. If you
        don&apos;t know it yet, leave it blank: the plan then says &ldquo;Social
        Security not entered&rdquo; until you enter it. Type 0 if you will get
        none.
      </p>
      <Button type="submit" size="sm" disabled={!complete || create.isPending}>
        Create retirement settings
      </Button>
    </form>
  );
}
