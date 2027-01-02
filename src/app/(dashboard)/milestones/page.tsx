/**
 * Milestones page — The Money Guy Show's and the Bogleheads' rules and
 * milestones, the household's own goals, what's reached and what's next.
 */

import { MilestonesContent } from "./milestones-content";

const isDemoOnly = process.env.DEMO_ONLY === "true";

export default function MilestonesPage() {
  return <MilestonesContent isDemoOnly={isDemoOnly} />;
}
