"use client";

/** Form for creating a new performance account with institution, type, ownership, and category fields. */

import React, { useState } from "react";
import {
  ACCOUNT_TYPE_CONFIG,
  getAllCategories,
  getParentCategory,
  PARENT_CATEGORY_VALUES,
  parentCategoryFor,
  type AccountCategory,
  type ParentCategory,
} from "@/lib/config/account-types";

export function CreateAccountForm({
  people,
  defaultAccountType,
  onSubmit,
  onCancel,
  isPending,
}: {
  people: { id: number; name: string }[];
  /** Pre-select the account type — e.g. when opened from a contribution
   *  form that already knows the type it needs an institution for. */
  defaultAccountType?: AccountCategory;
  onSubmit: (vals: {
    institution: string;
    accountType: string;
    subType: string | null;
    label: string | null;
    displayName: string | null;
    ownerPersonId: number | null;
    ownershipType: "individual" | "joint";
    parentCategory: "Retirement" | "Portfolio";
    isActive: boolean;
    displayOrder: number;
  }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [institution, setInstitution] = useState("");
  const [accountType, setAccountType] = useState<AccountCategory>(
    defaultAccountType ?? getAllCategories()[0]!,
  );
  const [subType, setSubType] = useState("");
  const [label, setLabel] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [ownerPersonId, setOwnerPersonId] = useState<string>("");
  const [ownershipType, setOwnershipType] = useState<"individual" | "joint">(
    "individual",
  );
  // Asked only where the type leaves it open (brokerage), which starts unpicked
  // and can't be created so.
  const [chosenCategory, setChosenCategory] = useState<ParentCategory>();
  const asksCategory = getParentCategory(accountType) === null;
  const parentCategory = parentCategoryFor(accountType, chosenCategory);

  const typeOptions = getAllCategories().map((c) => ({
    value: c,
    label: ACCOUNT_TYPE_CONFIG[c].displayLabel,
  }));

  return (
    <div className="space-y-3">
      <div className="text-muted text-xs font-semibold tracking-wider uppercase">
        New Account
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className="block">
          <span className="text-muted text-xs">Institution</span>
          <input
            type="text"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-muted text-xs">Account Type</span>
          <select
            value={accountType}
            onChange={(e) => setAccountType(e.target.value as AccountCategory)}
            className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          >
            {typeOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-muted text-xs">Sub-Type</span>
          <input
            type="text"
            value={subType}
            onChange={(e) => setSubType(e.target.value)}
            placeholder="e.g. ESPP, Rollover"
            className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-muted text-xs">Label</span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Long Term"
            className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-muted text-xs">Ownership</span>
          <select
            value={ownershipType}
            onChange={(e) => {
              const v = e.target.value as "individual" | "joint";
              setOwnershipType(v);
              if (v === "joint") setOwnerPersonId("");
            }}
            className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          >
            <option value="individual">Individual</option>
            <option value="joint">Joint</option>
          </select>
        </label>
        {ownershipType === "individual" && (
          <label className="block">
            <span className="text-muted text-xs">Owner</span>
            <select
              value={ownerPersonId}
              onChange={(e) => setOwnerPersonId(e.target.value)}
              className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
            >
              <option value="">Select...</option>
              {people.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {asksCategory && (
          <label className="block">
            <span className="text-muted text-xs">Category</span>
            <select
              value={parentCategory ?? ""}
              onChange={(e) =>
                setChosenCategory(e.target.value as ParentCategory)
              }
              className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
            >
              {!parentCategory && <option value="">Select...</option>}
              {PARENT_CATEGORY_VALUES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="text-muted text-xs">Display Name</span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Optional"
            className="border-strong mt-1 block w-full rounded border px-2 py-1.5 text-sm"
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() =>
            parentCategory &&
            onSubmit({
              institution,
              accountType,
              subType: subType.trim() || null,
              label: label.trim() || null,
              displayName: displayName.trim() || null,
              ownerPersonId: ownerPersonId ? parseInt(ownerPersonId, 10) : null,
              ownershipType,
              parentCategory,
              isActive: true,
              displayOrder: 0,
            })
          }
          disabled={
            isPending || !institution || !accountType || !parentCategory
          }
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {isPending ? "Creating..." : "Create Account"}
        </button>
        <button
          onClick={onCancel}
          className="text-muted hover:text-primary px-3 py-1.5 text-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
