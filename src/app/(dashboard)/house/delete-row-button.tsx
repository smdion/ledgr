import { X } from "lucide-react";
import { IconButton } from "@/components/ui/button";

/** The X that deletes a row, shown on hover. Its click doesn't open the row for editing. */
export function DeleteRowButton({
  label,
  onDelete,
}: {
  /** Names the row it deletes, for its tooltip and screen readers. */
  label: string;
  onDelete: () => void;
}) {
  return (
    <IconButton
      variant="danger-ghost"
      size="xs"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onDelete();
      }}
      className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
    >
      <X aria-hidden="true" className="h-3.5 w-3.5" />
    </IconButton>
  );
}
