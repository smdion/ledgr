"use client";

import { InlineSelect } from "./contribution-accounts-inline";

const SET_ON_PARTS = [{ value: "parts", label: "Set on each sub-account" }];

/** An account's owner. Read-only when its parts belong to different owners:
 *  each sub-account then holds its own. */
export function AccountOwnerSelect({
  ownerPersonId,
  partsDiffer,
  personOptions,
  onUpdate,
}: {
  ownerPersonId: number | null;
  partsDiffer: boolean;
  personOptions: { value: string; label: string }[];
  onUpdate: (updates: Record<string, unknown>) => void;
}) {
  const owner = ownerPersonId ? String(ownerPersonId) : "joint";
  return (
    <InlineSelect
      label="Owner"
      value={partsDiffer ? "parts" : owner}
      options={partsDiffer ? SET_ON_PARTS : personOptions}
      disabled={partsDiffer}
      onChange={(val) =>
        onUpdate(
          val === "joint"
            ? { ownerPersonId: null, ownershipType: "joint" }
            : { ownerPersonId: parseInt(val, 10), ownershipType: "individual" },
        )
      }
    />
  );
}
