"use client";

import { useState } from "react";
import { useDraftCommit } from "@/lib/hooks/use-draft-commit";

/**
 * One House card's edits: its add form, and the row being edited with its drafts. The page
 * calls it, so a half-typed edit outlasts the card while the page reloads its data.
 */
export function useCardEdits<Form extends Record<string, string>>(
  startForm: Form,
) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(startForm);
  const [editing, setEditing] = useState<number | null>(null);
  const { drafts, setDraft } = useDraftCommit();
  return {
    adding,
    setAdding,
    form,
    changeForm: (change: Partial<Form>) =>
      setForm((prev) => ({ ...prev, ...change })),
    editing,
    setEditing,
    drafts,
    setDraft,
  };
}
