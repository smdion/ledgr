"use client";

/** The House page's Home Improvements card: each item by year, its add form and its edit row. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { useDraftCommit } from "@/lib/hooks/use-draft-commit";
import { formatCurrency } from "@/lib/utils/format";

/** The card's form, edit row and saves. The page calls it, so they outlast a reload of its
 *  data. */
export function useHomeImprovementEdits(
  thisYear: string,
  invalidateAll: () => void,
) {
  const [addingHI, setAddingHI] = useState(false);
  const [newHIYear, setNewHIYear] = useState(thisYear);
  const [newHIDesc, setNewHIDesc] = useState("");
  const [newHICost, setNewHICost] = useState("");
  const [editingHI, setEditingHI] = useState<number | null>(null);
  const { drafts: hiDraft, setDraft: setHIDraft } = useDraftCommit();
  const addHIMutation = trpc.assets.addHomeImprovement.useMutation({
    onSuccess: () => {
      invalidateAll();
      setAddingHI(false);
      setNewHIDesc("");
      setNewHICost("");
    },
  });
  const deleteHIMutation = trpc.assets.deleteHomeImprovement.useMutation({
    onSuccess: invalidateAll,
  });
  const updateHIMutation = trpc.assets.updateHomeImprovement.useMutation({
    onSuccess: () => {
      invalidateAll();
      setEditingHI(null);
    },
  });
  return {
    addingHI,
    setAddingHI,
    newHIYear,
    setNewHIYear,
    newHIDesc,
    setNewHIDesc,
    newHICost,
    setNewHICost,
    editingHI,
    setEditingHI,
    hiDraft,
    setHIDraft,
    addHIMutation,
    deleteHIMutation,
    updateHIMutation,
  };
}

type HomeImprovement =
  RouterOutputs["assets"]["computeSummary"]["homeImprovements"][number];
type EditsProps = { edits: ReturnType<typeof useHomeImprovementEdits> };

export function HomeImprovementsCard({
  homeImprovements,
  hiTotal,
  edits,
}: EditsProps & { homeImprovements: HomeImprovement[]; hiTotal: number }) {
  const { addingHI, setAddingHI } = edits;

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
        <button
          onClick={() => setAddingHI((p) => !p)}
          className="text-caption bg-surface-elevated text-muted hover:bg-surface-strong rounded px-2 py-1 font-medium transition-colors"
        >
          {addingHI ? "Cancel" : "+ Add"}
        </button>
      }
    >
      {addingHI && <AddHomeImprovementForm edits={edits} />}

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

function AddHomeImprovementForm({ edits }: EditsProps) {
  const {
    newHIYear,
    setNewHIYear,
    newHIDesc,
    setNewHIDesc,
    newHICost,
    setNewHICost,
    addHIMutation,
  } = edits;
  return (
    <div className="mb-2 flex items-center gap-2 border-b py-2">
      <input
        aria-label="Year"
        type="number"
        value={newHIYear}
        onChange={(e) => setNewHIYear(e.target.value)}
        className="border-strong bg-surface-primary w-16 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
        placeholder="Year"
      />
      <input
        aria-label="Description"
        type="text"
        value={newHIDesc}
        onChange={(e) => setNewHIDesc(e.target.value)}
        placeholder="Description"
        className="border-strong bg-surface-primary flex-1 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
        autoFocus
      />
      <input
        aria-label="Cost"
        type="number"
        value={newHICost}
        onChange={(e) => setNewHICost(e.target.value)}
        placeholder="Cost"
        className="border-strong bg-surface-primary w-24 rounded border px-2 py-1 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
      />
      <Button
        size="xs"
        onClick={() => {
          if (newHIDesc.trim() && newHICost && newHIYear) {
            addHIMutation.mutate({
              year: Number(newHIYear),
              description: newHIDesc.trim(),
              cost: Number(newHICost),
            });
          }
        }}
        disabled={!newHIDesc.trim() || !newHICost || !newHIYear}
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
  const {
    editingHI,
    setEditingHI,
    hiDraft,
    setHIDraft,
    deleteHIMutation,
    updateHIMutation,
  } = edits;
  return editingHI === hi.id ? (
    <div className="border-subtle flex items-center gap-2 border-b bg-blue-50/30 py-1 pl-3">
      <input
        type="text"
        value={hiDraft.desc ?? ""}
        onChange={(e) => setHIDraft("desc", e.target.value)}
        className="border-strong bg-surface-primary flex-1 rounded border px-2 py-0.5 text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
        autoFocus
      />
      <input
        type="number"
        value={hiDraft.cost ?? ""}
        onChange={(e) => setHIDraft("cost", e.target.value)}
        className="border-strong bg-surface-primary w-24 rounded border px-2 py-0.5 text-right text-xs focus:ring-1 focus:ring-blue-300 focus:outline-none"
      />
      <Button
        size="xs"
        onClick={() => {
          const desc = (hiDraft.desc ?? "").trim();
          const cost = hiDraft.cost ?? "";
          if (desc && cost) {
            updateHIMutation.mutate({
              id: hi.id,
              description: desc,
              cost: Number(cost),
            });
          }
        }}
        disabled={!(hiDraft.desc ?? "").trim() || !hiDraft.cost}
      >
        Save
      </Button>
      <button
        onClick={() => setEditingHI(null)}
        className="text-caption bg-surface-elevated text-muted hover:bg-surface-strong rounded px-1.5 py-0.5 font-medium transition-colors"
      >
        Cancel
      </button>
    </div>
  ) : (
    <div
      className="group border-subtle flex cursor-pointer items-center justify-between border-b py-1 pl-3"
      onClick={() => {
        setEditingHI(hi.id);
        setHIDraft("desc", hi.description);
        setHIDraft("cost", String(hi.cost));
      }}
    >
      <div className="min-w-0 flex-1">
        <span className="text-muted">{hi.description}</span>
        {hi.note && (
          <p className="text-caption text-faint truncate">{hi.note}</p>
        )}
      </div>
      <div className="flex items-center gap-1">
        <span className="font-medium">{formatCurrency(hi.cost)}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            deleteHIMutation.mutate({ id: hi.id });
          }}
          className="text-faint p-0.5 transition-all hover:text-red-600 md:opacity-0 md:group-hover:opacity-100"
          title="Delete"
        >
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
