/** Whether onboarding keeps the first-admin gate closed (with no local admin):
 *  the stored flag when set, else whether a person exists. A restore or import keeps today's
 *  gate by it; firstRunState also closes a stored false while Authentik is configured. */
export function onboardingClosesGate(
  flag: boolean | null,
  peopleExist: boolean,
): boolean {
  return flag ?? peopleExist;
}
