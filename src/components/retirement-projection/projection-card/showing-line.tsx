/** The line under the headline cards: what the page is showing, and the Adjust button that opens
 *  the settings behind it. */
import { DisclosureButton } from "@/components/ui/disclosure-button";
import { buttonClasses } from "@/components/ui/button-looks";
import type { DollarBasis } from "@/lib/config/enum-values";
import { COAST_FIRE_RUN_LABELS } from "@/lib/config/display-labels/coast-fire-run";
import {
  PROFILE_PANEL_LABELS,
  SHOWING_LINE_LABELS,
} from "@/lib/config/display-labels/retirement-projection";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type { ProjectionState } from "../projection-table-types";
import { stopSavingAnswers } from "./compute-controls";
import { stopSavingLabels } from "./compute-zone";
import { DOLLARS_GROUP, DOLLARS_LABELS } from "./dollars-pills";
import { VIEW_LABELS, viewPeople } from "./person-view-pills";

/** The saved picks the page shows, worded by the page that loads them. */
export type SavedPicks = {
  profile: string;
  /** Each person's retirement age. */
  retire: string;
  /** The picked snapshot's date; null for the latest. */
  snapshot: string | null;
};

/** One fact. `changed` marks a choice that isn't the usual one. */
function Fact({
  label,
  value,
  changed = false,
}: {
  label: string;
  value: string;
  changed?: boolean;
}) {
  const { bg, text } = STATUS_COLORS.amber;
  return (
    <div>
      <dt className="text-faint inline">{label}</dt>{" "}
      <dd className={`inline ${changed ? `rounded px-1.5 ${bg} ${text}` : ""}`}>
        {value}
      </dd>
    </div>
  );
}

export function ShowingLine({
  state,
  people,
  dollarMode,
  picks,
  open,
  onToggle,
}: {
  state: ProjectionState;
  people: { id: number; name: string }[] | undefined;
  dollarMode: DollarBasis;
  picks?: SavedPicks;
  open: boolean;
  onToggle: () => void;
}) {
  const { projectionView, isPersonFiltered, personFilterName } = state;
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between print:hidden">
      <dl
        aria-label={SHOWING_LINE_LABELS.name}
        className="text-label text-secondary flex flex-wrap gap-x-3.5 gap-y-0.5"
      >
        {picks && (
          <>
            <Fact label={PROFILE_PANEL_LABELS.title} value={picks.profile} />
            <Fact
              label={PROFILE_PANEL_LABELS.ages.retirementAge.label}
              value={picks.retire}
            />
          </>
        )}
        <Fact
          label={COAST_FIRE_RUN_LABELS.stopSavingGroup}
          value={stopSavingLabels(stopSavingAnswers(state))[projectionView]}
          changed={projectionView !== "baseline"}
        />
        {viewPeople(state, people).length > 1 && (
          <Fact
            label={VIEW_LABELS.group}
            value={isPersonFiltered ? personFilterName : VIEW_LABELS.joint}
            changed={isPersonFiltered}
          />
        )}
        <Fact
          label={DOLLARS_GROUP}
          value={DOLLARS_LABELS[dollarMode]}
          changed={dollarMode !== "real"}
        />
        {picks?.snapshot && (
          <Fact
            label={SHOWING_LINE_LABELS.snapshot}
            value={picks.snapshot}
            changed
          />
        )}
      </dl>
      <DisclosureButton
        open={open}
        onToggle={onToggle}
        className={`${buttonClasses("secondary", "sm")} min-h-10 shrink-0 sm:min-h-0`}
      >
        {SHOWING_LINE_LABELS.adjust}
      </DisclosureButton>
    </div>
  );
}
