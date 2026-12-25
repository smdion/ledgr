"use client";

import { Badge } from "@/components/ui/badge";
import { SYNC_DIRECTION_CHIPS } from "@/lib/config/display-labels/integrations";
import type { ApiSyncDirection } from "@/lib/config/enum-values";

/** A mapping's sync direction. With `onChange`, a click moves it to the next direction. */
export function SyncDirectionChip({
  direction,
  onChange,
  disabled,
}: {
  direction: ApiSyncDirection;
  onChange?: (next: ApiSyncDirection) => void;
  disabled?: boolean;
}) {
  const chip = SYNC_DIRECTION_CHIPS[direction];
  return (
    <Badge
      color={chip.color}
      size="sm"
      case="normal"
      className="whitespace-nowrap"
      title={onChange && `Sync: ${direction} (click to change)`}
      onClick={onChange && (() => onChange(chip.next))}
      disabled={disabled}
    >
      {chip.label}
    </Badge>
  );
}
