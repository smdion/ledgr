"use client";

import { Fragment } from "react";
import { InlineEdit } from "@/components/ui/inline-edit";
import { PROFILE_PANEL_LABELS } from "@/lib/config/display-labels/retirement-projection";
import {
  ChipEdit,
  ChipPeople,
  SettingChip,
} from "@/components/ui/setting-chip";

type AgeField = "retirementAge" | "endAge" | "ssStartAge";

type AgeProps<F extends AgeField> = {
  /** Each person, or the household's one entry when there is no per-person list. */
  people: readonly ({ personId: number; name: string } & Record<F, number>)[];
  field: F;
  /** Gets each saved whole age, from `min` to `max` when given. */
  onSave: (personId: number, age: number) => void;
  min?: number;
  max?: number;
  isEditable: boolean;
};

/** One person's age field: its value, and a save that takes whole ages in range only. */
const ageEdit = <F extends AgeField>(
  { field, onSave, min = -Infinity, max = Infinity, isEditable }: AgeProps<F>,
  person: AgeProps<F>["people"][number],
) => ({
  value: String(person[field]),
  onSave: (v: string) => {
    const n = parseInt(v, 10);
    if (n >= min && n <= max) onSave(person.personId, n);
  },
  type: "number" as const,
  isEditable,
});

/** Each person's age, edited in place. Names show only for two or more people. */
export function PersonAgeInputs<F extends AgeField>({
  labelCls,
  className,
  ...age
}: AgeProps<F> & { labelCls: string; className: string }) {
  return age.people.map((p) => (
    <Fragment key={p.personId}>
      {age.people.length > 1 && <span className={labelCls}>{p.name}</span>}
      <InlineEdit {...ageEdit(age, p)} className={className} />
    </Fragment>
  ));
}

/** The same ages as one Profile settings chip, named and explained by its field. */
export function PersonAgeChip<F extends AgeField>(age: AgeProps<F>) {
  const { label, tip } = PROFILE_PANEL_LABELS.ages[age.field];
  return (
    <SettingChip label={label} tip={tip}>
      <ChipPeople people={age.people}>
        {(p) => <ChipEdit {...ageEdit(age, p)} />}
      </ChipPeople>
    </SettingChip>
  );
}
