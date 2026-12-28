"use client";

import React, { useState } from "react";
import type { CreateDeductionData } from "./types";
import { DEDUCTION_PRESETS } from "@/lib/config/paycheck-presets";
import { FormInput, FormSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";

/** A paycheck add form's box: a recessed panel under the section it adds to. */
export const ADD_FORM_BOX =
  "border-default bg-surface-sunken space-y-2 rounded-lg border p-3";

export function AddDeductionForm({
  jobId,
  isPretax,
  onSave,
  onCancel,
}: {
  jobId: number;
  isPretax: boolean;
  onSave: (data: CreateDeductionData) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  // The presets for the stub section this form adds to.
  const presets = DEDUCTION_PRESETS.filter((p) => p.isPretax === isPretax);
  const [presetKey, setPresetKey] = useState(presets[0]!.key);
  const preset = presets.find((p) => p.key === presetKey) ?? presets[0]!;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !amount.trim()) return;
    onSave({
      jobId,
      deductionName: name.trim(),
      amountPerPeriod: amount.replace(/[^0-9.]/g, ""),
      isPretax: preset.isPretax,
      ficaExempt: preset.ficaExempt,
    });
  };

  return (
    <form onSubmit={handleSubmit} className={`${ADD_FORM_BOX} text-sm`}>
      <p className="text-muted text-xs font-medium uppercase">
        New {isPretax ? "Pre-Tax" : "Post-Tax"} Deduction
      </p>
      <div className="flex gap-2">
        <FormInput
          aria-label="Deduction name"
          type="text"
          placeholder="Name (e.g. Dental)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="flex-1"
          autoFocus
        />
        <FormInput
          aria-label="Deduction amount per period"
          type="number"
          placeholder="$/period"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          step="0.01"
          min="0"
          className="!w-24"
        />
      </div>
      {presets.length > 1 && (
        <FormSelect
          aria-label="How your pay stub lists it"
          value={presetKey}
          onChange={(e) => setPresetKey(e.target.value)}
          className="text-xs"
        >
          {presets.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </FormSelect>
      )}
      <AddFormActions onCancel={onCancel} />
    </form>
  );
}

/** A paycheck add form's Add (its submit) and Cancel. */
export function AddFormActions({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex gap-2">
      <Button type="submit" size="sm">
        Add
      </Button>
      <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
