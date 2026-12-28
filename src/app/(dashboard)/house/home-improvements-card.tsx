"use client";

/** The House page's Home Improvements card: each item by year, its add form and its edit row. */
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { asButton } from "@/components/ui/as-button";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";
import { AddToggle } from "@/components/ui/add-toggle";
import { DeleteRowButton } from "@/components/ui/delete-row-button";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { useCardEdits } from "./use-card-edits";

/** The card's form, edit row and saves. The page calls it, so they outlast a reload of its
 *  data. */
export function useHomeImprovementEdits(
  thisYear: string,
  invalidateAll: () => void,
) {
  const edits = useCardEdits({ year: thisYear, desc: "", cost: "" });
  // Every save here is admin-only.
  const canEdit = isAdmin(useUser());
  const add = trpc.assets.addHomeImprovement.useMutation({
    onSuccess: () => {
      invalidateAll();
      edits.setAdding(false);
      edits.changeForm({ desc: "", cost: "" });
    },
  });
  const remove = trpc.assets.deleteHomeImprovement.useMutation({
    onSuccess: invalidateAll,
  });
  const update = trpc.assets.updateHomeImprovement.useMutation({
    onSuccess: () => {
      invalidateAll();
      edits.setEditing(null);
    },
  });
  return { ...edits, canEdit, add, remove, update };
}

type HomeImprovement =
  RouterOutputs["assets"]["computeSummary"]["homeImprovements"][number];
type EditsProps = { edits: ReturnType<typeof useHomeImprovementEdits> };

export function HomeImprovementsCard({
  homeImprovements,
  hiTotal,
  edits,
}: EditsProps & { homeImprovements: HomeImprovement[]; hiTotal: number }) {
  const { adding, setAdding, canEdit } = edits;

  // Group home improvements by year
  const hiByYear = new Map<number, HomeImprovement[]>();
  for (const hi of homeImprovements) {
    const items = hiByYear.get(hi.year) ?? [];
    items.push(hi);
    hiByYear.set(hi.year, items);
  }
  const hiYears = Array.from(hiByYear.keys()).sort((a, b) => b - a);

  return (
    <Card
      title={
        <>
          Home Improvements{" "}
          <span className="text-faint ml-1 text-xs font-normal">
            ({formatCurrency(hiTotal)} total)
          </span>
        </>
      }
      headerRight={
        canEdit && <AddToggle adding={adding} setAdding={setAdding} />
      }
    >
      {adding && <AddHomeImprovementForm edits={edits} />}

      {hiYears.length === 0 ? (
        <p className="text-faint text-sm">No home improvements recorded.</p>
      ) : (
        hiYears.map((year) => {
          const items = hiByYear.get(year) ?? [];
          return (
            <div key={year}>
              <div className="text-faint mt-3 mb-1 text-xs font-medium first:mt-0">
                {year}
              </div>
              {items.map((hi) => (
                <HomeImprovementRow key={hi.id} hi={hi} edits={edits} />
              ))}
            </div>
          );
        })
      )}
    </Card>
  );
}

function AddHomeImprovementForm({
  edits: { form, changeForm, add },
}: EditsProps) {
  return (
    <div className="mb-2 flex items-center gap-2 border-b py-2">
      <input
        aria-label="Year"
        type="number"
        value={form.year}
        onChange={(e) => changeForm({ year: e.target.value })}
        className="border-strong bg-surface-primary w-16 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
        placeholder="Year"
      />
      <input
        aria-label="Description"
        type="text"
        value={form.desc}
        onChange={(e) => changeForm({ desc: e.target.value })}
        placeholder="Description"
        className="border-strong bg-surface-primary flex-1 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
        autoFocus
      />
      <input
        aria-label="Cost"
        type="number"
        value={form.cost}
        onChange={(e) => changeForm({ cost: e.target.value })}
        placeholder="Cost"
        className="border-strong bg-surface-primary w-24 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
      />
      <Button
        size="xs"
        onClick={() => {
          if (form.desc.trim() && form.cost && form.year) {
            add.mutate({
              year: Number(form.year),
              description: form.desc.trim(),
              cost: Number(form.cost),
            });
          }
        }}
        disabled={!form.desc.trim() || !form.cost || !form.year}
      >
        Save
      </Button>
    </div>
  );
}

function HomeImprovementRow({
  hi,
  edits,
}: EditsProps & { hi: HomeImprovement }) {
  const { editing, setEditing, drafts, setDraft, remove, update, canEdit } =
    edits;
  const summary = (
    <>
      <div className="min-w-0 flex-1">
        <span className="text-muted">{hi.description}</span>
        {hi.note && (
          <p className="text-caption text-faint truncate">{hi.note}</p>
        )}
      </div>
      <span className="font-medium">{formatCurrency(hi.cost)}</span>
    </>
  );
  return editing === hi.id ? (
    <div className="border-subtle flex items-center gap-2 border-b bg-blue-50/30 py-1 pl-3">
      <input
        aria-label="Description"
        type="text"
        value={drafts.desc ?? ""}
        onChange={(e) => setDraft("desc", e.target.value)}
        className="border-strong bg-surface-primary flex-1 rounded border px-2 py-0.5 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
        autoFocus
      />
      <input
        aria-label="Cost"
        type="number"
        value={drafts.cost ?? ""}
        onChange={(e) => setDraft("cost", e.target.value)}
        className="border-strong bg-surface-primary w-24 rounded border px-2 py-0.5 text-right text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
      />
      <Button
        size="xs"
        onClick={() => {
          const desc = (drafts.desc ?? "").trim();
          const cost = drafts.cost ?? "";
          if (desc && cost) {
            update.mutate({
              id: hi.id,
              description: desc,
              cost: Number(cost),
            });
          }
        }}
        disabled={!(drafts.desc ?? "").trim() || !drafts.cost}
      >
        Save
      </Button>
      <Button variant="secondary" size="xs" onClick={() => setEditing(null)}>
        Cancel
      </Button>
    </div>
  ) : (
    <div className="group border-subtle flex items-center gap-1 border-b py-1 pl-3">
      {canEdit ? (
        <div
          className="flex min-w-0 flex-1 cursor-pointer items-center justify-between"
          {...asButton(() => {
            setEditing(hi.id);
            setDraft("desc", hi.description);
            setDraft("cost", String(hi.cost));
          })}
        >
          {summary}
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 items-center justify-between">
          {summary}
        </div>
      )}
      {canEdit && (
        <DeleteRowButton
          label={`Delete ${hi.description}`}
          onDelete={() => remove.mutate({ id: hi.id })}
        />
      )}
    </div>
  );
}
