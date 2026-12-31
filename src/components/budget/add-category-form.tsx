"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { TextAction } from "@/components/ui/text-action";

type AddCategoryFormProps = {
  onCreateCategory: (categoryName: string) => void;
};

export function AddCategoryForm({ onCreateCategory }: AddCategoryFormProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!showForm) {
    return (
      <div className="mt-3">
        <TextAction tone="link" onClick={() => setShowForm(true)}>
          + New Category
        </TextAction>
      </div>
    );
  }

  const handleSubmit = () => {
    if (!name.trim()) {
      setValidationError("Category name is required");
      return;
    }
    setValidationError(null);
    onCreateCategory(name.trim());
    setShowForm(false);
    setName("");
  };

  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <input
          aria-label="New category name"
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setValidationError(null);
          }}
          placeholder="Category name..."
          className={`rounded border px-2 py-1 text-xs ${validationError ? "border-red-400" : ""}`}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleSubmit();
            } else if (e.key === "Escape") {
              setShowForm(false);
              setName("");
              setValidationError(null);
            }
          }}
        />
        <Button size="xs" onClick={handleSubmit}>
          Create
        </Button>
        <Button
          variant="secondary"
          size="xs"
          onClick={() => {
            setShowForm(false);
            setName("");
            setValidationError(null);
          }}
        >
          Cancel
        </Button>
        <span className="text-caption text-faint">
          Creates the category — you&apos;ll then add items to it
        </span>
      </div>
      <FormError message={validationError} />
    </div>
  );
}
