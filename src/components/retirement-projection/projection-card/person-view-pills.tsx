/** The toolbar's person view pills: Joint and each person. */
import { PillBtn, LabeledPillGroup } from "@/components/ui/pill-btn";
import type { ProjectionState } from "../projection-table-types";
import { NO_ACCOUNTS_NOTE } from "../no-rows-note";

/** The group's name and its everyone choice, which the showing line reads too. */
export const VIEW_LABELS = { group: "View", joint: "Joint" } as const;

type ViewPeople = readonly { id: number; name: string }[];

/** Who a view can show; one person has no view to pick. */
export const viewPeople = (
  { enginePeople }: Pick<ProjectionState, "enginePeople">,
  people: ViewPeople | undefined,
): ViewPeople => people ?? enginePeople ?? [];

export function PersonViewPills({
  state,
  people,
}: {
  state: ProjectionState;
  people: { id: number; name: string }[] | undefined;
}) {
  const { personFilter, setPersonFilter, hasIndividualAccountData } = state;
  const shown = viewPeople(state, people);
  // A run with no account rows has no per-person balances, so the person
  // pills are disabled rather than showing $0 everywhere.
  const personViewDisabledTitle = hasIndividualAccountData
    ? undefined
    : NO_ACCOUNTS_NOTE;
  return (
    <>
      {shown.length > 1 && (
        <LabeledPillGroup label={VIEW_LABELS.group}>
          <PillBtn
            active={personFilter === "all"}
            onClick={() => setPersonFilter("all")}
            label={VIEW_LABELS.joint}
          />
          {shown.map((p) => (
            <PillBtn
              key={p.id}
              active={personFilter === p.id}
              onClick={() => setPersonFilter(p.id)}
              label={p.name}
              disabled={!!personViewDisabledTitle}
              title={personViewDisabledTitle}
            />
          ))}
        </LabeledPillGroup>
      )}
    </>
  );
}
