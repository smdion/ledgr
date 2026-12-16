"use client";

import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  MIX_ISSUE_TEXT,
  growthModelNote,
  setAsideText,
} from "@/lib/config/display-labels/growth";

/** The notes above the growth card: the profile's unreadable stored choices, the household's
 *  notes from the move to one glide path, and each mix it set aside. Everyone sees them; an
 *  admin uses, discards or dismisses while the profile tabs are unlocked. */
export function GrowthModelNotes({
  modelNotes,
  editable,
  retirementProfileId,
  profileName,
  onUsed,
}: {
  modelNotes: string[];
  editable: boolean;
  retirementProfileId: number;
  /** Null until the profile list loads; Use it waits for it. */
  profileName: string | null;
  onUsed: () => Promise<unknown>;
}) {
  const utils = trpc.useUtils();
  const query = trpc.growthModel.getSetAside.useQuery();
  const refresh = () => utils.growthModel.getSetAside.invalidate();
  const use = trpc.growthModel.useSetAside.useMutation({
    onSuccess: () => Promise.all([refresh(), onUsed()]),
  });
  const discard = trpc.growthModel.discardSetAside.useMutation({
    onSuccess: refresh,
  });
  const dismiss = trpc.growthModel.dismissNote.useMutation({
    onSuccess: refresh,
  });
  const data = query.data;
  const writes = [use, discard, dismiss];
  const pending = writes.some((w) => w.isPending);
  const failed = writes.find((w) => w.error)?.error;
  const shown =
    modelNotes.length +
    (data?.notes.length ?? 0) +
    (data?.setAside.length ?? 0);
  if (shown === 0 && !failed) return null;

  return (
    <div role="note" className="mb-3 space-y-1.5 text-xs">
      {modelNotes.map((text) => (
        <p
          key={text}
          className="rounded bg-amber-50 px-2 py-1.5 text-amber-700"
        >
          {text}
        </p>
      ))}
      {data?.notes.map((note) => (
        <div
          key={note.index}
          className="flex items-center justify-between gap-2 rounded bg-blue-50 px-2 py-1.5 text-blue-800"
        >
          <span>{growthModelNote(note.kind, note.value)}</span>
          {editable && (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                dismiss.mutate({
                  index: note.index,
                  expectedRevision: data.revision,
                })
              }
            >
              Dismiss
            </Button>
          )}
        </div>
      ))}
      {data?.setAside.map((entry) => (
        <div
          key={entry.index}
          className="flex flex-wrap items-center justify-between gap-2 rounded bg-blue-50 px-2 py-1.5 text-blue-800"
        >
          <span>
            {setAsideText(entry.source, entry.preset)}
            {!entry.canUse && ` ${MIX_ISSUE_TEXT[entry.issue]}`}
          </span>
          {editable && (
            <span className="flex gap-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={pending || !entry.canUse || profileName === null}
                onClick={() =>
                  use.mutate({
                    index: entry.index,
                    expectedRevision: data.revision,
                    retirementProfileId,
                  })
                }
              >
                Use it for {profileName}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() =>
                  discard.mutate({
                    index: entry.index,
                    expectedRevision: data.revision,
                  })
                }
              >
                Discard
              </Button>
            </span>
          )}
        </div>
      ))}
      {failed && (
        <p role="alert" className="text-red-600">
          {failed.message}
        </p>
      )}
    </div>
  );
}
