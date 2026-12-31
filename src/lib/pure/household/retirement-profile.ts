/** A profile's settings row: it has one, whoever the primary person is. */
export const pickProfileSettingsRow = <T extends { profileId: number | null }>(
  rows: readonly T[],
  profileId: number | null,
): T | undefined => rows.find((r) => r.profileId === profileId);
