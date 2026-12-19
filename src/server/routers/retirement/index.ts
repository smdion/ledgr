/** Retirement router for readiness analysis including savings rates, employer matches, tax bucket projections, profile-switching scenarios, and retirement-settings/scenario/override CRUD. */
import { createTRPCRouter } from "../../trpc";
import { profilePeopleProcedures } from "./profile-people";
import { settingsProcedures } from "./settings";
import { overrideProcedures } from "./overrides";
import { profileProcedures } from "./profiles";

export const retirementRouter = createTRPCRouter({
  ...profilePeopleProcedures,
  ...settingsProcedures,
  ...overrideProcedures,
  ...profileProcedures,
});
