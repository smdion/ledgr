/** Historical data router providing year-end balance history, per-person salary/bonus records, home improvements, other assets, and historical notes management. */
import { calendarYear } from "@/lib/utils/date";
import { and, asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { zId, zMoneyNumber, zYear } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { upsertHistoricalNote } from "@/server/data/historical-notes";
import { loadYearAssets } from "@/server/services/net-worth/year-assets";
import { withYearJustEnded } from "@/server/services/net-worth/year-just-ended";
import { toNumber } from "@/lib/utils/numbers";
import { getAllPeople } from "@/server/data/people";
import {
  resolvePersonYearIncome,
  yearGrossIncome,
} from "@/lib/pure/household/year-income";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { loadEffectiveSalaryProfileNoted } from "@/server/services/profiles/salary-profile-notes";
import {
  bonusNeedsSalaryRefusal,
  bonusNeedsYearSalaryRefusal,
} from "@/lib/config/pay-refusals";
import { countedJobs, findActiveJob } from "@/lib/pure/household/profiles";
import { personForSave } from "@/server/services/household/person-for-save";
import { zYearEndTargeting } from "@/lib/pure/net-worth/year-end-targeting.schema";

export const historicalRouter = createTRPCRouter({
  /**
   * Year-end history with each year's assets, notes and per-person salaries; the current year's
   * salaries come from the active Salary Profile until they are recorded. The year that just
   * ended is there too, marked `notClosed`, until it is closed.
   */
  computeSummary: protectedProcedure
    .input(zYearEndTargeting)
    .query(async ({ ctx, input }) => {
      const [loaded, people, jobs, historicalSalaryRows, earnings] =
        await Promise.all([
          loadYearAssets(ctx.db, ctx.scope.asOf, input),
          getAllPeople(ctx.db),
          ctx.db.select().from(schema.jobs).orderBy(asc(schema.jobs.startDate)),
          ctx.db.select().from(schema.historicalSalaries),
          listPaycheckEarnings(ctx.db),
        ]);
      const { notes, warnings } = loaded;
      const years = await withYearJustEnded(ctx.db, ctx.scope.asOf, loaded);

      const currentYear = ctx.scope.asOf.getFullYear();
      // A person's recorded row for the year stands in for their job's pay, so it needs no note.
      const recorded = new Set(
        historicalSalaryRows
          .filter((row) => row.year === currentYear)
          .map((row) => row.personId),
      );
      const counted = countedJobs(jobs, ctx.scope.asOf).filter(
        (job) => !recorded.has(job.personId),
      );
      const { salaryMap: salaryProfileActiveMap, notes: payNotes } =
        await loadEffectiveSalaryProfileNoted(ctx.db, null, counted, counted);

      // Past years come only from historical_salaries; the current year is
      // each person's income as finalizing records it (`yearGrossIncome`).
      const salaryDetailsByYear = new Map<
        number,
        Map<string, { base: number; bonus: number; total: number }>
      >();
      const personIdByName: Record<string, number> = {};
      for (const person of people) personIdByName[person.name] = person.id;

      const setSalary = (
        year: number,
        name: string,
        base: number,
        bonus: number,
      ) => {
        if (!salaryDetailsByYear.has(year))
          salaryDetailsByYear.set(year, new Map());
        salaryDetailsByYear
          .get(year)!
          .set(name, { base, bonus, total: base + bonus });
      };
      for (const row of historicalSalaryRows) {
        const person = people.find((p) => p.id === row.personId);
        if (!person || row.year === currentYear) continue;
        const [base, bonus] = [toNumber(row.salary), toNumber(row.bonus)];
        setSalary(row.year, person.name, base, bonus);
      }
      const { perPerson } = yearGrossIncome(
        currentYear,
        currentYear,
        people,
        jobs,
        new Map(
          historicalSalaryRows
            .filter((row) => row.year === currentYear)
            .map((row) => [row.personId, row]),
        ),
        salaryProfileActiveMap,
        ctx.scope.asOf,
        earnings,
      );
      for (const { person, income } of perPerson)
        if (income)
          setSalary(currentYear, person.name, income.salary, income.bonus);

      // Merge all data into year-end rows
      const history = years.map(({ row, assets }) => ({
        ...row,
        homeImprovementItems: assets.homeImprovementItems,
        otherAssets: assets.otherAssets,
        otherAssetItems: assets.otherAssetItems,
        salaryDetails: Object.fromEntries(
          salaryDetailsByYear.get(row.year) ?? [],
        ),
      }));

      return {
        history,
        personIdByName,
        notes,
        payNotes,
        warnings,
      };
    }),

  /** Update editable fields on a net_worth_annual row (income/tax + otherLiabilities only). */
  update: adminProcedure
    .input(
      z.object({
        year: zYear,
        fields: z
          .object({
            /** Null: not known. */
            grossIncome: zMoneyNumber.nullable().optional(),
            combinedAgi: zMoneyNumber.optional(),
            ssaEarnings: zMoneyNumber.optional(),
            effectiveTaxRate: z.number().optional(),
            taxesPaid: zMoneyNumber.optional(),
            propertyTaxes: zMoneyNumber.optional(),
            otherLiabilities: zMoneyNumber.optional(),
          })
          .superRefine(fitsColumnsOf(schema.netWorthAnnual)),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { year, fields } = input;

      // Find the row by year
      const rows = await ctx.db.select().from(schema.netWorthAnnual);
      const row = rows.find((r) => calendarYear(r.yearEndDate) === year);
      if (!row) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `No year-end history found for ${year}.`,
        });
      }

      // Build update object — only include fields that were provided
      const updates: Record<string, string | null> = {};
      for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined /* superjson keeps a key sent as undefined */) {
          updates[key] = value === null ? null : String(value);
        }
      }

      if (Object.keys(updates).length === 0) return { ok: true };

      await ctx.db
        .update(schema.netWorthAnnual)
        .set(updates)
        .where(eq(schema.netWorthAnnual.id, row.id));

      return { ok: true };
    }),

  /**
   * Upsert one (person, year); editing `salary` or `bonus` keeps the other. With no row,
   * a salary alone takes the bonus of `computeSummary`'s live estimate for the current year, or 0
   * for another. A bonus alone needs a salary to go with: the live estimate's, else it is refused.
   */
  upsertSalary: adminProcedure
    .input(
      z.object({
        personId: zId,
        year: zYear,
        salary: zMoneyNumber.optional(),
        bonus: zMoneyNumber.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db
        .select()
        .from(schema.historicalSalaries)
        .where(
          and(
            eq(schema.historicalSalaries.personId, input.personId),
            eq(schema.historicalSalaries.year, input.year),
          ),
        );
      const person = { sent: input.personId, stored: existing[0]?.personId };
      const name = await personForSave(ctx.db, person, "this salary");

      let fallbackSalary = toNumber(existing[0]?.salary);
      let fallbackBonus = toNumber(existing[0]?.bonus);
      const currentYear = ctx.scope.asOf.getFullYear();
      if (
        name !== null &&
        !existing[0] &&
        input.year !== currentYear &&
        input.salary === undefined
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: bonusNeedsYearSalaryRefusal(name, input.year),
        });
      if (!existing[0] && input.year === currentYear) {
        const [jobs, salaryProfileActiveMap, earnings] = await Promise.all([
          ctx.db.select().from(schema.jobs),
          loadEffectiveSalaryProfile(ctx.db, null),
          listPaycheckEarnings(ctx.db),
        ]);
        const activeJob = findActiveJob(jobs, input.personId, ctx.scope.asOf);
        // The row stores salary and bonus; other pay stays on the Salary Profile.
        const comp = resolvePersonYearIncome(
          input.year,
          ctx.scope.asOf.getFullYear(),
          undefined,
          activeJob,
          salaryProfileActiveMap,
          earnings,
        );
        if (comp) {
          fallbackSalary = comp.salary;
          fallbackBonus = comp.bonus;
        } else if (input.salary === undefined && activeJob)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: bonusNeedsSalaryRefusal(activeJob.employerName),
          });
      }

      const salary = (input.salary ?? fallbackSalary).toFixed(2);
      const bonus = (input.bonus ?? fallbackBonus).toFixed(2);
      const rows = await ctx.db
        .insert(schema.historicalSalaries)
        .values({ personId: input.personId, year: input.year, salary, bonus })
        .onConflictDoUpdate({
          target: [
            schema.historicalSalaries.personId,
            schema.historicalSalaries.year,
          ],
          set: { salary, bonus },
        })
        .returning();
      return rows[0]!;
    }),

  // --- Historical Notes ---

  /** Save the note on one year's field; a blank note deletes it. */
  upsertNote: adminProcedure
    .input(
      z.object({
        year: zYear,
        field: z.string().min(1),
        note: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await upsertHistoricalNote(ctx.db, input);
      return { ok: true };
    }),
});
