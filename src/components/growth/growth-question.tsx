"use client";

import { trpc } from "@/lib/trpc";
import { useUser, hasPermission } from "@/lib/context/user-context";
import { Callout } from "@/components/ui/callout";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  GROWTH_CHOICE_NAME,
  GROWTH_QUESTION,
} from "@/lib/config/display-labels/growth-choice";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/glide-path-names";
import type { UnansweredGrowth } from "@/lib/config/growth-model.schema";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { useProfileGrowthWrites } from "./use-profile-growth-writes";

/** One profile the question asks about: its name, what it ran on until now, and the choices. It
 *  leaves the list once answered. */
function ProfileQuestion({
  profile: { id, name, simulation },
  typedRates,
  editable,
}: {
  profile: UnansweredGrowth["profiles"][number];
  typedRates: boolean;
  editable: boolean;
}) {
  const writes = useProfileGrowthWrites(id);
  return (
    <li className="space-y-1">
      <p>
        <span className="font-semibold">{name}</span>{" "}
        {GROWTH_QUESTION.before({
          simulation: simulation && {
            key: simulation,
            name: SIMULATION_PRESET_LABELS[simulation],
          },
          typedRates,
        })}
      </p>
      {editable && (
        <SegmentedControl
          ariaLabel={`${GROWTH_CHOICE_NAME} for ${name}`}
          value={null}
          disabled={writes.pending}
          options={SIMULATION_PRESET_KEYS.map((key) => ({
            value: key,
            label: SIMULATION_PRESET_LABELS[key],
          }))}
          onChange={writes.pick}
        />
      )}
      {writes.error && (
        <p role="alert" className="text-red-600">
          {writes.error.message}
        </p>
      )}
    </li>
  );
}

/** Asks which growth choice each Retirement Profile without one gets; nothing once each has one.
 *  Not behind the padlock: an unanswered profile holds no choice a stray click could change. */
export function GrowthQuestion() {
  const editable = hasPermission(useUser(), "scenario");
  const { data } = trpc.growthModel.listUnanswered.useQuery();
  if (!data || data.profiles.length === 0) return null;
  return (
    <Callout tone="warn">
      <section aria-label={GROWTH_QUESTION.title} className="space-y-3 text-xs">
        <h4 className="text-sm font-semibold">{GROWTH_QUESTION.title}</h4>
        <p>{GROWTH_QUESTION.why}</p>
        {data.typedRates && <p>{GROWTH_QUESTION.typedRates}</p>}
        {!editable && <p>{GROWTH_QUESTION.cantChoose}</p>}
        <ul className="space-y-3">
          {data.profiles.map((profile) => (
            <ProfileQuestion
              key={profile.id}
              profile={profile}
              typedRates={data.typedRates}
              editable={editable}
            />
          ))}
        </ul>
      </section>
    </Callout>
  );
}
