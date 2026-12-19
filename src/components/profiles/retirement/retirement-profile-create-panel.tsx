import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { FormError } from "@/components/ui/form-error";
import { FormField, FormSelect } from "@/components/forms";
import { ProfileCreateRow } from "@/components/profiles/profile-create-row";
import { useInvalidateRetirement } from "./use-invalidate-retirement";

/** Create-new panel: the new profile's name, and the profile it starts as a full copy of. */
export function RetirementProfileCreatePanel({
  profiles,
  defaultSourceId,
  onCancel,
  onSaved,
}: {
  profiles: readonly { id: number; name: string }[];
  defaultSourceId: number;
  onCancel: () => void;
  onSaved: (newId: number) => void;
}) {
  const invalidate = useInvalidateRetirement();
  const [name, setName] = useState("");
  const [sourceProfileId, setSourceProfileId] = useState(defaultSourceId);

  const createMutation =
    trpc.retirement.retirementProfiles.duplicate.useMutation({
      onSuccess: (created) => {
        invalidate();
        onSaved(created.id);
      },
    });

  return (
    <div className="bg-surface-sunken rounded-lg p-4">
      <FormError
        error={createMutation.error}
        prefix="Failed to create profile"
        className="mb-3"
      />

      <ProfileCreateRow
        name={name}
        onNameChange={setName}
        namePlaceholder="e.g. Retire at 60"
        onCancel={onCancel}
        onCreate={() =>
          createMutation.mutate({ sourceProfileId, name: name.trim() })
        }
        isPending={createMutation.isPending}
      >
        <FormField label="Copy of">
          <FormSelect
            value={sourceProfileId}
            onChange={(e) => setSourceProfileId(Number(e.target.value))}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </FormSelect>
        </FormField>
      </ProfileCreateRow>
      <p className="text-caption text-faint mt-3">
        Starts as a full copy. Changing it never changes the original.
      </p>
    </div>
  );
}
