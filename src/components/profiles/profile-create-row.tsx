import type { ReactNode } from "react";
import { FormField, FormInput } from "@/components/forms";
import { Button } from "@/components/ui/button";

/** The top of every "+ New" panel: the new profile's name, the tab's own field, and the buttons. */
export function ProfileCreateRow({
  name,
  onNameChange,
  namePlaceholder,
  onCancel,
  onCreate,
  isPending,
  children,
}: {
  name: string;
  onNameChange: (name: string) => void;
  namePlaceholder: string;
  onCancel: () => void;
  onCreate: () => void;
  isPending: boolean;
  /** The field beside the name: a description, or the profile to copy. */
  children: ReactNode;
}) {
  return (
    <form
      className="flex items-start justify-between gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onCreate();
      }}
    >
      <div className="grid flex-1 grid-cols-1 gap-3 @lg:grid-cols-2">
        <FormField label="Name">
          <FormInput
            type="text"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={namePlaceholder}
          />
        </FormField>
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-6">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!name.trim() || isPending}>
          {isPending ? "Creating…" : "Create"}
        </Button>
      </div>
    </form>
  );
}
