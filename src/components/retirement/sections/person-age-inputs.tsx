"use client";

import { Fragment } from "react";
import { InlineEdit } from "@/components/ui/inline-edit";

type AgeField = "retirementAge" | "endAge" | "ssStartAge";

type Props<F extends AgeField> = {
  /** Each person, or the household's one entry when there is no per-person list. */
  people: readonly ({ personId: number; name: string } & Record<F, number>)[];
  field: F;
  /** Gets each saved whole age, from `min` to `max` when given. */
  onSave: (personId: number, age: number) => void;
  min?: number;
  max?: number;
  labelCls: string;
  className: string;
  isEditable: boolean;
};

/** Each person's age, edited in place. Names show only for two or more people. */
export function PersonAgeInputs<F extends AgeField>({
  people,
  field,
  onSave,
  min = -Infinity,
  max = Infinity,
  labelCls,
  className,
  isEditable,
}: Props<F>) {
  return people.map((p) => (
    <Fragment key={p.personId}>
      {people.length > 1 && <span className={labelCls}>{p.name}</span>}
      <InlineEdit
        value={String(p[field])}
        onSave={(v) => {
          const n = parseInt(v, 10);
          if (n >= min && n <= max) onSave(p.personId, n);
        }}
        type="number"
        className={className}
        isEditable={isEditable}
      />
    </Fragment>
  ));
}
