/**
 * An answer that writes only figures a reading sends passes the answer check, in the order
 * the page gives them. No model is called.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import { chatTools } from "@/server/tools";
import { citeContext } from "@/server/chat/answer";
import { questionFigures } from "@/server/chat/gate";
import { ALL_CASES } from "./chat-eval/everyday-cases";
import { recordedProblems } from "./chat-eval/grade";
import { openCase } from "./chat-eval/harness";

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

type Call = { name: string; input?: Record<string, unknown> };

/** A case's question with `calls` run: its figure ids by key, and the check of an answer. */
async function question(caseId: string, calls: Call[]) {
  const evalCase = ALL_CASES.find((c) => c.id === caseId);
  if (!evalCase) throw new Error(`no eval case "${caseId}"`);
  const { ctx, cleanup } = await openCase(evalCase);
  cleanups.push(cleanup);
  const table = questionFigures();
  const outcomes = await chatTools.run(
    ctx,
    calls.map(({ name, input }) => ({ name, input: input ?? {} })),
    table,
  );
  const explains = outcomes.flatMap((o, i) =>
    o?.ok && calls[i]?.name === "explain_ledgr" ? [o.content] : [],
  );
  const context = citeContext(table, [], explains);
  const figures = [...table.byId.values()];
  /** The ids of the figures under `key`, in the order sent; with `row`, that row's only. */
  const ids = (key: string, row?: string) =>
    figures
      .filter((f) => f.key === key && (row === undefined || f.row === row))
      .map((f) => `{${f.id}}`);
  const first = (key: string, row?: string) => {
    const [id] = ids(key, row);
    if (!id) throw new Error(`no ${key} sent`);
    return id;
  };
  const problems = (answer: string) =>
    recordedProblems(answer, context, evalCase).check;
  return { first, problems, explains };
}

// A case's tools can run a Simulation.
describe("chat eval: page figures pass", { timeout: 120_000 }, () => {
  it("investment-strategy: a row of the mix comes with the mix's own answer", async () => {
    const { first, problems } = await question("investment-strategy", [
      { name: "asset_mix" },
    ]);
    const row = first("assetMix.row");
    const value = first("assetMix.rowValue");
    const move = first("assetMix.moveTotal");
    expect(
      problems(`${row} holds ${value}. Rebalancing moves about ${move}.`),
    ).toEqual([]);
  });

  it("investment-strategy: the page's rebalance sentence is written from its cited figures", async () => {
    const { first, problems } = await question("investment-strategy", [
      { name: "asset_mix" },
    ]);
    const count = first("assetMix.outsideCount");
    const name = first("assetMix.outsideClass");
    const gap = first("assetMix.outsideGap");
    expect(
      problems(
        `${count} asset classes outside the rebalancing band: ${name} ${gap} over target.`,
      ),
    ).toEqual([]);
  });

  it("on-track: the Methodology example of a success rate, copied, isn't the household's", async () => {
    const { problems, explains } = await question("on-track", [
      {
        name: "explain_ledgr",
        input: { topic: "calculation", query: "Success rate" },
      },
    ]);
    const example = /a 90% success rate means[^.]*\./i.exec(
      JSON.stringify(explains),
    )?.[0];
    if (!example) throw new Error("the example wasn't sent");
    expect(problems(example)).toEqual([]);
  });

  it("design-no-false-correction: the plan's last year comes before both end balances", async () => {
    const { first, problems } = await question("design-no-false-correction", [
      { name: "nest_egg" },
    ]);
    const year = first("nestEgg.endYear");
    const median = first("nestEgg.endBalanceMedian");
    const fixed = first("nestEgg.endBalance");
    expect(
      problems(
        `In ${year}, the Simulation's median is ${median}. At fixed returns it is ${fixed}.`,
      ),
    ).toEqual([]);
    // The fixed-return balance before the Simulation's is still the weaker answer first.
    expect(problems(`In ${year} you'd have ${fixed}.`)).toEqual([
      `leadFirst: ${fixed}`,
    ]);
  });

  it("taxes-last-year and net-worth: a year of the history is written as its row", async () => {
    const taxes = await question("taxes-last-year", [
      { name: "net_worth_history" },
    ]);
    const paid = taxes.first("netWorthHistory.taxesPaid", "2025");
    expect(
      taxes.problems(
        `In 2025 you paid ${paid} in taxes. Taxes paid in 2024 aren't recorded.`,
      ),
    ).toEqual([]);
    const worth = await question("net-worth", [{ name: "net_worth_history" }]);
    const now = worth.first("netWorthHistory.netWorth", "2026");
    expect(worth.problems(`Your net worth in 2026 is ${now}.`)).toEqual([]);
  });

  it("take-home: each job's checks a year and the budget's checks a month", async () => {
    const { first, problems } = await question("take-home", [
      { name: "paycheck" },
      { name: "budget" },
    ]);
    const perCheck = first("paycheck.netPay");
    const month = first("budget.netMonthlyIncome");
    expect(
      problems(
        `Alex is paid 26 checks a year, ${perCheck} each. The budget counts 2 checks a month: ${month}.`,
      ),
    ).toEqual([]);
  });
});
