import { asc } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import {
  retirementProfileHouseholdInput,
  retirementProfilePersonInput,
  saveRetirementProfilePerson,
  upsertRetirementProfileHouseholdFields,
} from "@/server/services/profiles/retirement-profile-people";

export const profilePeopleProcedures = {
  retirementProfilePeople: createTRPCRouter({
    /**
     * Every Retirement profile's per-person rows (retirement age, end age, Social Security),
     * by profile then person.
     */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.retirementProfilePeople)
        .orderBy(
          asc(schema.retirementProfilePeople.profileId),
          asc(schema.retirementProfilePeople.personId),
        ),
    ),

    // The write path for per-person Retirement Age, Rule of 55 and Social Security
    // benefit: the engine reads them from `retirement_profile_people`.
    upsertPerson: adminProcedure
      .input(
        retirementProfilePersonInput.superRefine(
          fitsColumnsOf(schema.retirementProfilePeople),
        ),
      )
      .mutation(saveRetirementProfilePerson),

    // Sets the sent end age or Social Security start age on every person's row
    // in the profile, for API callers. The screens edit each person's row
    // through upsertPerson.
    upsertHouseholdFields: adminProcedure
      .input(retirementProfileHouseholdInput)
      .mutation(upsertRetirementProfileHouseholdFields),
  }),
};
