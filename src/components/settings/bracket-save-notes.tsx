"use client";

import { FormError } from "@/components/ui/form-error";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";

/** What the last withholding-table save said: a refusal (a row below 0), or
 *  the warning a saved table carries when its rows don't continue. */
export function BracketSaveNotes({
  save: { error, data },
}: {
  save: {
    error: { message: string } | null;
    data?: { warning: string | null } | undefined;
  };
}) {
  return (
    <>
      <FormError message={error?.message} className="mb-3" />
      <StoredDataNotes notes={data?.warning ? [data.warning] : []} />
    </>
  );
}
