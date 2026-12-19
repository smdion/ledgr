"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** The words for how many profiles read a shared item: "1 profile", "2 profiles". */
export function profileCount(n: number): string {
  return `${n} ${n === 1 ? "profile" : "profiles"}`;
}

/** Edit, or Cancel (with any extra action) and Save, for one editor. */
export function EditBar({
  name,
  editing,
  editable,
  pending,
  extra,
  onEdit,
  onCancel,
  onSave,
}: {
  /** The item's name, so each button says which item it acts on. */
  name: string;
  editing: boolean;
  editable: boolean;
  pending: boolean;
  extra?: ReactNode;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (!editing)
    return editable ? (
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Edit ${name}`}
        onClick={onEdit}
      >
        Edit
      </Button>
    ) : null;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Cancel editing ${name}`}
        onClick={onCancel}
      >
        Cancel
      </Button>
      {extra}
      <Button
        variant="primary"
        size="sm"
        aria-label={`Save ${name}`}
        onClick={onSave}
        disabled={pending}
      >
        Save
      </Button>
    </>
  );
}

/** A way back from a household's own numbers to the source Ledgr reads without them (`to` names
 *  it), asking first and naming how many profiles it reaches. Confirm waits while a save is pending. */
export function GoBackToSource({
  what,
  label,
  to,
  usedBy,
  disabled,
  pending,
  onReset,
}: {
  what: string;
  label: string;
  to: string;
  usedBy: number;
  disabled: boolean;
  pending: boolean;
  onReset: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        aria-label={`Put ${what} back to ${to}`}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
    );
  return (
    <span className="flex items-center gap-2">
      <span className="text-caption text-muted">
        Put {what} back to {to} for {profileCount(usedBy)}?
      </span>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => {
          onReset();
          setAsking(false);
        }}
      >
        Confirm
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </span>
  );
}
