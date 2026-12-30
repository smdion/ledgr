/** The shown profile's name, in the Profile panel and the Retirement page's showing line. */
export const shownProfileName = (
  profiles: readonly { id: number; name: string }[],
  profileId: number | null,
): string =>
  profiles.find((p) => p.id === profileId)?.name ?? "Current Retirement";

/** The Profile panel's name: a picker of the Retirement Profiles for an admin with two or
 *  more, else the shown profile's name. */
export function ProfilePicker({
  profiles,
  profileId,
  activeProfileId,
  onActivate,
  admin,
}: {
  profiles: { id: number; name: string }[];
  /** The profile the panel shows. */
  profileId: number;
  activeProfileId: number | null;
  onActivate: (id: number) => void;
  admin: boolean;
}) {
  if (profiles.length > 1 && admin) {
    return (
      <select
        className="bg-surface-primary rounded border px-1.5 py-0.5 text-xs"
        value={activeProfileId ?? ""}
        onChange={(e) => onActivate(Number(e.target.value))}
        aria-label="Active retirement profile"
        title="Makes this the active Retirement profile everywhere"
      >
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    );
  }
  return (
    <span className="text-xs font-medium">
      {shownProfileName(profiles, profileId)}
    </span>
  );
}
