"use client";

import { useState } from "react";
import {
  isEditedOnCard,
  type EditedOnCard,
} from "@/lib/config/display-labels/growth-picks";
import type { GlidePathKey } from "@/lib/constants/glide-path";

/** Picking a growth choice: one that can run is made at once; one in `needRows` is set up first,
 *  and its editor's save makes it. The growth card and the upgrade question pick through this. */
export function useChoiceSetUp(
  needRows: readonly GlidePathKey[],
  onPick: (key: GlidePathKey) => void,
) {
  const [opened, setOpened] = useState<EditedOnCard | null>(null);
  return {
    /** The choice being set up; none once its rows are saved. */
    choice: opened && needRows.includes(opened) ? opened : null,
    pick: (key: GlidePathKey) => {
      if (isEditedOnCard(key) && needRows.includes(key)) return setOpened(key);
      setOpened(null);
      onPick(key);
    },
    cancel: () => setOpened(null),
  };
}
