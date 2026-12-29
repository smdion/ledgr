"use client";

/** Settings tab for managing household members (name, date of birth, primary flag, spouse) using the generic DataTable with an inline person form. */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin, canTakeStep } from "@/lib/context/user-context";
import { FormField, FormInput, FormSelect } from "@/components/forms";
import { Toggle } from "@/components/ui/toggle";
import { Checkbox } from "@/components/ui/checkbox";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import {
  RETURN_SETUP_TITLE,
  manyPrimaryPeopleNote,
  unusedPrimaryMarkHint,
} from "@/lib/config/display-labels";
import { formatDate } from "@/lib/utils/format";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { DataTable, DataTableFormActions } from "./data-table";
import { PeopleReturnSetup } from "./people-return";

export function PeopleSettings() {
  const user = useUser();
  const admin = isAdmin(user);
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.people.list.useQuery();
  // A person's age, primary mark or spouse feeds most pages' figures.
  const onSuccess = () => utils.invalidate();
  const deleteMut = trpc.people.delete.useMutation({ onSuccess });
  const createMut = trpc.people.create.useMutation({ onSuccess });
  const updateMut = trpc.people.update.useMutation({ onSuccess });
  const spouseMut = trpc.people.setSpouse.useMutation({ onSuccess });
  const [returnOpen, setReturnOpen] = useState(false);
  const people = data ?? [];
  const nameOf = (id: number | null) =>
    people.find((p) => p.id === id)?.name ?? null;
  const primary = getPrimaryPerson(people);
  const otherPrimaries = people
    .filter((p) => p.alsoMarkedPrimary)
    .map((p) => p.name);

  return (
    <div className="space-y-3">
      {primary && otherPrimaries.length > 0 && (
        <StoredDataNotes
          notes={[
            manyPrimaryPeopleNote(
              primary.name,
              otherPrimaries,
              canTakeStep(user),
            ),
          ]}
        />
      )}
      <DataTable
        title="People"
        columns={[
          { key: "id", label: "ID" },
          { key: "name", label: "Name" },
          { key: "dateOfBirth", label: "Date of Birth" },
          {
            key: "isPrimaryUser",
            label: "Primary",
            render: (r) => (r.isPrimaryUser ? "Yes" : ""),
          },
          {
            key: "spousePersonId",
            label: "Spouse",
            render: (r) => {
              // Two people: the joint return's spouses are the two of them (shown, not chosen).
              if (people.length < 3) {
                const other = people.find((p) => p.id !== r.id);
                return other ? (
                  <span
                    className="text-muted"
                    title="On a joint return, the spouses are the household's two people"
                  >
                    {other.name} (if filing jointly)
                  </span>
                ) : (
                  ""
                );
              }
              if (!admin) return nameOf(r.spousePersonId) ?? "";
              return (
                <FormSelect
                  aria-label={`${r.name}'s spouse`}
                  title="Who files a joint return with this person. It decides Social Security spousal benefits, the RMD spouse table, spousal IRA room and the shared family HSA limit."
                  value={r.spousePersonId ?? ""}
                  disabled={spouseMut.isPending}
                  onChange={(e) =>
                    spouseMut.mutate({
                      id: r.id,
                      spousePersonId:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                >
                  <option value="">None</option>
                  {people
                    .filter((p) => p.id !== r.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </FormSelect>
              );
            },
          },
          {
            key: "medicarePartD",
            label: "Medicare Part D",
            render: (r) => (r.medicarePartD ? "Yes" : "No"),
          },
          {
            key: "medicareStart",
            label: "Medicare starts",
            render: (r) =>
              r.medicareStart
                ? formatDate(`${r.medicareStart}-01`, "short")
                : "At 65",
          },
        ]}
        data={data}
        isLoading={isLoading}
        onDelete={admin ? (id) => deleteMut.mutate({ id }) : undefined}
        isDeleting={deleteMut.isPending}
        renderForm={
          admin
            ? (editing, onClose) => (
                <PersonForm
                  initial={editing}
                  usedPrimaryName={
                    editing?.alsoMarkedPrimary ? (primary?.name ?? null) : null
                  }
                  onSubmit={(vals) => {
                    if (editing) {
                      updateMut.mutate(
                        { id: editing.id, ...vals },
                        { onSuccess: onClose },
                      );
                    } else {
                      createMut.mutate(vals, { onSuccess: onClose });
                    }
                  }}
                  onCancel={onClose}
                  isPending={createMut.isPending || updateMut.isPending}
                />
              )
            : undefined
        }
      />
      {people.length >= 2 && (
        <CollapsibleSection
          title={RETURN_SETUP_TITLE}
          open={returnOpen}
          onToggle={() => setReturnOpen(!returnOpen)}
        >
          <PeopleReturnSetup people={people} />
        </CollapsibleSection>
      )}
    </div>
  );
}

function PersonForm({
  initial,
  usedPrimaryName,
  onSubmit,
  onCancel,
  isPending,
}: {
  initial: {
    name: string;
    dateOfBirth: string;
    isPrimaryUser: boolean;
    medicarePartD: boolean;
    medicareStart: string | null;
  } | null;
  /** Set when `initial` is stored as primary but Ledgr uses this other person: the box starts unchecked. */
  usedPrimaryName: string | null;
  onSubmit: (v: {
    name: string;
    dateOfBirth: string;
    isPrimaryUser: boolean;
    medicarePartD: boolean;
    medicareStart: string | null;
  }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [dob, setDob] = useState(initial?.dateOfBirth ?? "");
  const [primary, setPrimary] = useState(
    (initial?.isPrimaryUser ?? false) && usedPrimaryName === null,
  );
  const [partD, setPartD] = useState(initial?.medicarePartD ?? true);
  const [medicareStart, setMedicareStart] = useState(
    initial?.medicareStart ?? "",
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          name,
          dateOfBirth: dob,
          isPrimaryUser: primary,
          medicarePartD: partD,
          medicareStart: medicareStart || null,
        });
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <FormField label="Name">
        <FormInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </FormField>
      <FormField label="Date of Birth">
        <FormInput
          type="date"
          value={dob}
          onChange={(e) => setDob(e.target.value)}
          required
        />
      </FormField>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={primary}
          onChange={(e) => setPrimary(e.target.checked)}
        />
        Primary User
      </label>
      {usedPrimaryName !== null && (
        <p className="text-caption text-muted basis-full">
          {unusedPrimaryMarkHint(usedPrimaryName)}
        </p>
      )}
      <Toggle
        isChecked={partD}
        onChange={setPartD}
        label="On Medicare Part D"
        title="From 65, someone not on Part D pays only the Part B part of the IRMAA surcharge"
      />
      <FormField label="Medicare starts (optional)">
        <FormInput
          type="month"
          placeholder="YYYY-MM"
          pattern="[0-9]{4}-(0[1-9]|1[0-2])"
          value={medicareStart}
          onChange={(e) => setMedicareStart(e.target.value)}
        />
      </FormField>
      <p className="text-caption text-muted basis-full">
        Leave Medicare starts empty for the month they turn 65. Enter when cover
        starts, not when they sign up: signing up after 65 starts Part A up to 6
        months earlier, but not before the month they turned 65. No money can go
        into an HSA from that month on, and the IRMAA surcharge counts from it.
      </p>
      <DataTableFormActions
        className="flex gap-2"
        editing={initial !== null}
        isPending={isPending}
        onCancel={onCancel}
      />
    </form>
  );
}
