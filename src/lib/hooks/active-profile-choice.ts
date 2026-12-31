import { pickActiveProfile } from "@/lib/pure/household/active-profile";

/** A kind's active profile as a page uses it: its id (null before the list loads, and when none is
 *  active) and the switch. */
export type ActiveProfileChoice<Id extends number | null> = [
  id: number | null,
  setActiveId: (id: Id) => void,
];

/** The active profile among a kind's list, and the switch through the kind's own `setActive`. While
 *  a switch runs, the profile it makes active shows as the active one; a refused one shows the
 *  profile active before. */
export function activeProfileChoice<Id extends number | null>(
  profiles: readonly { id: number; isActive: boolean }[] | undefined,
  setActive: {
    isPending: boolean;
    variables: { id: Id } | undefined;
    mutate: (input: { id: Id }) => void;
  },
): ActiveProfileChoice<Id> {
  const listed = pickActiveProfile(profiles ?? [])?.id ?? null;
  const switchingTo = setActive.isPending ? setActive.variables : undefined;
  return [
    switchingTo ? switchingTo.id : listed,
    (next) => setActive.mutate({ id: next }),
  ];
}
