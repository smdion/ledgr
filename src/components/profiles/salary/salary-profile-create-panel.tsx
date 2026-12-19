import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { FormError } from "@/components/ui/form-error";
import { FormField, FormInput } from "@/components/forms";
import { ProfileCreateRow } from "@/components/profiles/profile-create-row";

/**
 * Create-new panel, the one batch form: a profile row must exist before job
 * entries can go in it. Starts empty; jobs are added in ProfileEditPanel.
 */
export function ProfileCreatePanel({
  onCancel,
  onSaved,
}: {
  onCancel: () => void;
  onSaved: (newId?: number) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const createMutation = trpc.salaryProfile.create.useMutation({
    onSuccess: (created) => onSaved(created.id),
    onError: (e) => setError(e.message),
  });

  return (
    <div className="bg-surface-sunken rounded-lg p-4">
      {error && <FormError message={error} className="mb-3" />}

      <ProfileCreateRow
        name={name}
        onNameChange={setName}
        namePlaceholder="e.g. Promotion"
        onCancel={onCancel}
        onCreate={() =>
          createMutation.mutate({
            name,
            description: description || undefined,
          })
        }
        isPending={createMutation.isPending}
      >
        <FormField label="Description">
          <FormInput
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
          />
        </FormField>
      </ProfileCreateRow>
      <p className="text-caption text-faint mt-3">
        Starts completely empty — add jobs to it after creating.
      </p>
    </div>
  );
}
