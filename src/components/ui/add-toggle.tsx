import type { Dispatch, SetStateAction } from "react";
import { Button } from "./button";

/** A card's "+ Add", which reads "Cancel" while its add form is open. */
export function AddToggle({
  adding,
  setAdding,
}: {
  adding: boolean;
  setAdding: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <Button variant="secondary" size="xs" onClick={() => setAdding((p) => !p)}>
      {adding ? "Cancel" : "+ Add"}
    </Button>
  );
}
