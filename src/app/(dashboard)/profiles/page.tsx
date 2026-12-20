/**
 * Profiles page: Salary, Contribution, Savings and Retirement profiles plus
 * the What-If sandbox. Prefetches nothing of its own: the profile list comes
 * from the layout's shell prefetch, and the summary takes client selections.
 */
import { ProfilesContent } from "./profiles-content";

export default function ProfilesPage() {
  return <ProfilesContent />;
}
