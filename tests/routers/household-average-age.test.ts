/**
 * The household's average age and its high-income line with a child or a parent listed in People:
 * only the people the plan is for count. Worked by hand from Money Guy's rule, on 2025, a closed
 * year with $500,000 of net worth and $150,000 of income on record for three years:
 *   score = net worth ÷ (average age × income ÷ (10 + the years left until 40)).
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { peopleProcedures } from "@/server/routers/people";
import { contributionRouter } from "@/server/routers/contribution";
import { milestonesRouter } from "@/server/routers/milestones";
import { netWorthRouter } from "@/server/routers/net-worth";
import { settingsRouter } from "@/server/routers/settings";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { createTestCallerFor, seedJob } from "./setup";

const createTestCaller = createTestCallerFor({
  ...peopleProcedures,
  contribution: contributionRouter,
  milestones: milestonesRouter,
  netWorth: netWorthRouter,
  settings: settingsRouter,
});

type Household = {
  status?: "Single" | "HOH" | "MFJ";
  /** Dates of birth; the first is the primary person. */
  born: string[];
  /** Who has a job, by their place in `born`. */
  working: number[];
};

const COUPLE = ["1986-04-02", "1988-09-20"];
const CHILDREN = ["2018-05-05", "2021-05-05"];

describe("a child or a parent listed in People", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-14T12:00:00"));
    ctx = await createTestCaller();
  });
  afterEach(() => {
    ctx.cleanup();
    clearSharedBuilds();
    vi.useRealTimers();
  });

  const answersFor = async ({ status, born, working }: Household) => {
    const { caller, db } = ctx;
    if (status)
      await caller.settings.appSettings.upsert({
        key: "tax_filing_status",
        value: status,
      });
    const ids: number[] = [];
    for (const [i, dateOfBirth] of born.entries()) {
      const person = await caller.people.create({
        name: `Example ${i + 1}`,
        dateOfBirth,
        isPrimaryUser: i === 0,
      });
      ids.push(person!.id);
    }
    for (const i of working)
      seedJob(db, ids[i]!, {
        annualSalary: String(150_000 / working.length),
      });
    for (const year of [2023, 2024, 2025])
      db.insert(schema.netWorthAnnual)
        .values({
          yearEndDate: `${year}-12-31`,
          grossIncome: "150000",
          cash: "500000",
          houseValue: "0",
          otherAssets: "0",
          mortgageBalance: "0",
          otherLiabilities: "0",
          portfolioTotal: "0",
          portfolioByTaxLocation: { retirement: {}, portfolio: {} },
        })
        .run();
    // A joint debt is judged at the household's average age today.
    db.insert(schema.debts)
      .values({
        name: "Example loan",
        kind: "other",
        balance: "1000",
        balanceAsOf: "2026-08-01",
      })
      .run();
    const { years } = await caller.netWorth.computeDetailedHistory({});
    const closed = years.find((row) => row.year === 2025)!;
    const line = await caller.contribution.computeHighIncomeLine();
    const { debts } = await caller.milestones.computeInputs({});
    return {
      averageAge: closed.averageAge,
      score: closed.wealthScoreMarket,
      jointDebtAge: debts[0]!.ownerAge,
      line: line.threshold,
    };
  };

  it("a couple with two small children: their own average age, 38", async () => {
    // 38 × 150,000 ÷ 12 = 475,000. With the children in it the average was 21.75, and the score
    // 4.33, "Prodigious".
    const answers = await answersFor({
      status: "MFJ",
      born: [...COUPLE, ...CHILDREN],
      working: [0, 1],
    });
    expect(answers).toMatchObject({
      averageAge: 38,
      jointDebtAge: 39,
      line: 200_000,
    });
    expect(answers.score).toBeCloseTo(500_000 / 475_000, 10);
  });

  it("the same couple with no child listed: the same answers", async () => {
    const answers = await answersFor({
      status: "MFJ",
      born: COUPLE,
      working: [0, 1],
    });
    expect(answers.averageAge).toBe(38);
    expect(answers.score).toBeCloseTo(500_000 / 475_000, 10);
  });

  it("a couple with a parent who has no pay: the parent isn't in the average", async () => {
    // The parent, 71, made the average 49 and the score 500,000 ÷ 735,000.
    const answers = await answersFor({
      status: "MFJ",
      born: [...COUPLE, "1954-05-05"],
      working: [0, 1],
    });
    expect(answers.averageAge).toBe(38);
    expect(answers.score).toBeCloseTo(500_000 / 475_000, 10);
  });

  it("a couple with a parent who works: the parent's pay counts, and so does their age", async () => {
    const answers = await answersFor({
      status: "MFJ",
      born: [...COUPLE, "1954-05-05"],
      working: [0, 1, 2],
    });
    expect(answers.averageAge).toBeCloseTo((39 + 37 + 71) / 3, 10);
  });

  it("no filing status: a parent and a child get one person's line, a couple theirs", async () => {
    const parent = await answersFor({
      born: [COUPLE[0]!, CHILDREN[0]!],
      working: [0],
    });
    expect(parent.line).toBe(100_000);
    ctx.cleanup();
    ctx = await createTestCaller();
    const couple = await answersFor({ born: COUPLE, working: [0] });
    expect(couple.line).toBe(200_000);
  });
});
