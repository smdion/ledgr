# Ledgr: how it works

This page explains how Ledgr works to a developer who is new to the code. It starts with the path from a paycheck to the Retirement headline, because every other part hangs off that path. Then it covers each other area in a few paragraphs.

It describes the code as it is today. Where today's behaviour is a known wrong answer, the text says what the code does and points to [Not true yet](#not-true-yet). That section lists the changes already decided.

It leaves out what another file already says:

- The rules, and what Ledgr covers: [RULES.md](RULES.md).
- The words Ledgr uses: [GLOSSARY.md](GLOSSARY.md). This page uses them as defined there.
- Every table and column: [SCHEMA.md](SCHEMA.md) (generated).
- Every tRPC procedure: [API_ROUTERS.md](API_ROUTERS.md) (generated).
- Every figure on a screen: [FIGURES.md](FIGURES.md) (generated).
- Every calculation, its source and its tests: [CALCULATIONS.md](CALCULATIONS.md).
- The engine's files and the order of a year: [`src/lib/pure/engine/ARCHITECTURE.md`](../src/lib/pure/engine/ARCHITECTURE.md).
- Install, deploy, backups and release: [OPS.md](OPS.md). Tests: [CONTRIBUTING § Tests](../CONTRIBUTING.md#tests).

## From a paycheck to the Retirement headline

Follow one person who types a salary and a 401(k) percent on the Paycheck page. The steps below name the files to open, in order.

### The layers the path crosses

- **Pages.** `src/app/(dashboard)/<route>/page.tsx` is a thin server file. It renders `<route>-content.tsx`, a client component. Shared components are in `src/components/`.
- **Routers.** `src/server/routers/` holds the tRPC procedures. A router reads, calls a service or pure function, and saves.
- **Services and shared reads.** `src/server/services/<area>/` composes reads with pure code. `src/server/data/` holds the reads that several routers share.
- **Pure code.** `src/lib/pure/<area>/` holds every calculation. It imports no database code. The Projection's engine is `src/lib/pure/engine/`.
- **Config.** `src/lib/config/` holds data the code reads: account types, labels, law figures that never change by year.
- **Database.** `src/lib/db/` holds the schema, the shapes of stored JSON, migrations and backups.

`pnpm check:layers` enforces which layer can import which. Each tRPC call resolves the date once, as `ctx.scope.asOf` and the household's day `ctx.scope.today` (`src/server/trpc.ts`). Every function below takes that date as a parameter. Timers for scheduled work start in `src/instrumentation.node.ts`.

### 1. What the user types, and where it is saved

**The person and the job.** `people` holds a name and a date of birth. `jobs` holds who works where and from when to when, with a title. It also holds one after-tax plan contribution for one tax year, and marks each person's placeholder job for what-ifs. A job row holds no pay.

**The pay.** Pay lives in a Salary Profile: a named set of pay facts, of which one is active. The table is `salary_profiles`. Its `salaries` column is a JSON map from a job id to one complete entry: salary, bonus terms, pay schedule, W-4 choices and more. The shape is `salaryEntrySchema` in `src/lib/db/shapes/json-schemas.ts`.

The save runs like this:

1. The box is in `src/components/paycheck/person-paycheck.tsx`. The handlers are in `src/app/(dashboard)/paycheck/paycheck-content.tsx`.
2. `resolvePaycheckEditTarget` (`src/lib/pure/paycheck/paycheck-edit-target.ts`) decides where the edit saves: the Salary Profile, the Contribution Profile, or the job.
3. `salaryEntryEdit` (`src/lib/db/shapes/salary-entry-edit.ts`) checks the one field against the schema.
4. `salaryProfile.patchEntry` (`src/server/routers/salary-profiles.ts`) calls `src/server/services/profiles/salary-entry-writes.ts`. That locks the row and merges the one field into the job's entry.

**The contribution.** A `contribution_accounts` row holds a contribution's facts: the person, the job, the account type, the tax side and the employer match terms. The amount lives in a Contribution Profile. A profile's entry can also replace the match terms and switch the contribution off. The table is `contribution_profiles`. Its `contribution_active_fields` column is JSON with two maps: contribution accounts by id, and paycheck deductions by id. `paycheck_deductions` and `paycheck_earnings` name a job's other lines; their amounts sit in the profiles too.

The save is `contributionProfile.setAccountActiveFields` (`src/server/routers/contribution-profiles.ts`). `assertContributionSave` refuses a save that takes the active profile over an IRS limit, or further over it. It also refuses a second matched split of one account. Another profile that Changes by year switches to gets a warning instead. `patchActiveFieldEntry` (`src/server/services/contributions/active-field-writes.ts`) merges the field.

Two things to know:

- A job with no entry in the active Salary Profile has no pay recorded. That is missing, not $0. The same holds for a contribution with no value in the active Contribution Profile.
- An extra paycheck's take-home is worked out when it is read, from today's net pay per check (`shownNetPay` in `src/server/services/paycheck/job-net-pay.ts`). `loadPlannedTransactions` (`src/server/services/savings/planned-transactions.ts`) lists the ones sent to a savings fund beside the stored planned transactions. One is stored only when someone settles it, at that day's amount.

### 2. How one paycheck is worked out

The Paycheck page calls `paycheck.computeSummary`. The work is in `computePaycheckSummary` (`src/server/services/paycheck/summary.ts`):

1. `loadPaycheckData` and `jobPaycheckSetup` (`paycheck-setup.ts`) read the jobs and apply the two active profiles. `resolveCompensation` (`src/lib/pure/household/compensation.ts`) is the one place salary plus bonus is worked out.
2. `capForRequest` (`src/lib/pure/contributions/cap-request.ts`) holds each contribution to its IRS limit. It ends in the one limit rule, `capContributionsByLimitGroup`.
3. `buildPaycheckInputForJob` builds the input. `calculatePaycheck` (`src/lib/pure/paycheck/per-check.ts`) does the rest.

`calculatePaycheck` is the one paycheck calculation. It reads top to bottom in eight numbered steps:

1. Sort the lines into pre-tax and post-tax.
2. Work out the wages that Social Security and Medicare tax (FICA wages).
3. Federal withholding, by the IRS annualized method, from the year's withholding table (`check-withholding.ts`).
4. Social Security and Medicare.
5. A bonus estimate at the IRS flat rate.
6. The months with an extra paycheck.
7. The year schedule: every payday, the bonus in its month, Social Security stopping at the wage base.
8. The next pay date.

The year's tax return is a second calculation on the same income. `computeAnnualEarnings` (`src/lib/pure/household/household-income.ts`) sums every job a person holds in the year. `calculateHouseholdTax` (`src/lib/pure/tax/tax.ts`) then works out federal income tax with one standard deduction, plus Social Security and Medicare per person. The Paycheck and Taxes pages show both: what is withheld and what is owed.

Federal tax only: no state tax is in either figure. The child tax credit comes off the return once the children's birth years are typed on Taxes (`src/lib/pure/tax/child-tax-credit.ts`), and off each check when the job's W-4 claims it in Step 3. The Projection takes it off the tax on a working year's pay, for the children still under 17 in the year. Retired years count no credit. The return takes off a Traditional IRA contribution, less as income rises for someone who has a plan at work, or whose spouse has one (`src/lib/pure/tax/ira-deduction.ts`). Withholding never reads it.

"A known payday" sets the days a job pays on (`pay-periods-in-year.ts`): the 15th and the last day when it is a month's last day. With none, weekly and biweekly pay counts from the start date, twice-a-month pay is on the 1st and the 15th, and monthly pay is on the 1st. An employer may pay a January 1 check the December before. The job stores the one year whose first check was paid early (`first_check_early_year`): that year has one check fewer and the year before one more. Everything that counts paydays reads it through `PayCalendar`. Nothing stored means the calendar.

### 3. How a job and its contributions become the Projection's input

The Retirement page calls `projection.computeProjection`. The path is:

1. `computeProjection` (`src/server/services/projection/compute-projection.ts`).
2. `prepareProjectionRun` (`projection-run.ts`), which builds one run per request and shares it.
3. `fetchRetirementData` (`engine-payload/load.ts`): every table the Projection reads, in one batch.
4. `buildEnginePayload` (`engine-payload/build-engine-payload.ts`): most of the engine's input. It starts with `applyProfiles` (`load.ts`), which lays the Salary Profile, then the Contribution Profile, over the jobs and accounts.
5. `prepareEngineInput` (`projection-run.ts`): adds the withdrawal settings, the contribution and withdrawal Changes by year, and planned brokerage withdrawals.
6. `projectionResultFor`: the cached run, or a new one.

`buildEnginePayload` is one long function with its helpers beside it in `engine-payload/`. It settles these things (not in this order):

- **The profile.** The Retirement Profile and its settings row ([Profiles and Plans](#profiles-and-plans)).
- **The start date.** The plan starts on the date of the snapshot it reads: the selected one, else the latest. A snapshot is a dated set of account balances. With no snapshot, the plan starts today.
- **The jobs.** `plannedJobs` (`src/lib/pure/household/profiles.ts`) takes every job that hasn't ended by the household's today, whatever the snapshot's date. Each one pays in the months between its own dates, so a person can change jobs, hold two, or start one later. The rule is one file, `src/lib/pure/household/job-pay.ts`: a month a job starts or ends in counts by its days. The engine pays each year from it (`payInYear`), and the contributions are sized on the same pay.
- **The people.** `planPeople` (`src/lib/pure/household/plan-people.ts`) says who the plan is for: the household's couple, and any other adult with a job. Only their retirement ages, end ages and Social Security count. A child, or a parent with no job, takes no part. On Head of household or Qualifying surviving spouse there is no partner: another adult without a job is the filer's dependent, such as a child in college.
- **The dates.** `householdTimeline` gives the retirement year and the end year. Withdrawals start when the last person with a job retires.
- **The pay.** `payByJob` and `salariesByPerson` (`engine-payload/pay.ts`), with each person's raise. A raise nobody typed follows inflation: the plan's rate, and in the Simulation each run's own. A typed 0% means no raise. The Salary Cap holds pay to an amount in today's dollars, so the cap rises with the same inflation (`year-salary.ts`).
- **This year's contributions.** The paycheck's own totals per account type (`baseYearContributions`, `baseYearEmployerMatch`).
- **Later years' contributions.** Each contribution row becomes a `ContributionSpec` (`buildProfileContribData`). `capContributions` holds the specs to the limits. `profileYearSteps` builds them again for each later year whose jobs, pay or age limits differ, and sends each result as a "profile switch".
- **The opening balances.** `startingAccounts` and `openingParts` turn the snapshot's rows into `individualAccounts`: one entry per account part.
- **Tax tables.** `resolveTaxYear` picks the tax year and its tables (`src/lib/pure/tax/resolve-tax-year.ts`).
- **Growth, budgets and Changes by year.** The growth rates by age, the budget for working years and the Retirement budget, and the saved Changes by year for salary, budget and profiles. `prepareEngineInput` adds the contribution and withdrawal ones.

The result is cached. `projectionResultFor` (`projection-result.ts`, with the reads and writes in `projection-cache.ts`) keys the `projection_cache` table by a hash of the exact engine input and a hash of the engine's source. A changed input or a changed engine misses the cache.

### 4. The yearly loop

`calculateProjection` (`src/lib/pure/engine/projection.ts`) holds no money logic. It checks the input, builds a context and a state, and loops over the years. Each year runs `runPreYearSetup`, then one of two handlers. `isWorkingYear` (`year-phase.ts`) picks: every year before the retirement year is a working year.

`runPreYearSetup` settles what every year needs: the growth rate at the primary person's age, pay with its raise, any profile switch, and the spending target.

**A working year** is `runAccumulationYear`:

1. `sizeYearContributions` sizes the year's contributions and the employer match, and holds them to the limits (`capSpecs`, the same limit rule the pages call).
2. A contribution stops at its IRS limit, and the rest stays pay.
3. `runWorkingYearFlows` credits lump sums and contributions to the account parts, then grows every part (`growYear`).
4. `closeYearAccounts` writes the year's rows.

A working year draws what its spending needs beyond take-home pay and Social Security (`gap-year-need.ts`, `gap-year-draw.ts`). The spending is the budget for the working years. The take-home pay is `calculatePaycheck`'s money lines again (`checkAmounts`), at that year's pay (`src/lib/pure/paycheck/year-take-home.ts`), less the income tax the year owes on it. What the paycheck withholds isn't read. The draw reuses the retirement year's sizing, routing and tax. When pay covers the budget nothing is drawn, and pay left over is not saved. With no budget there is nothing to draw for. Contributions, lump sums and that draw move first, and then the year's growth is added: a whole year's, or the first year's part. Savings-goal draws and planned brokerage withdrawals come out after growth.

**The year someone retires** comes in two kinds.

- **One person stops before the other.** The years between are still working years, and draw as any working year does. A profile can stop all saving in the years someone has stopped (`gapYearStopSaving`).
- **The last person stops.** That year is a retirement year. A job with a last day pays until that day, whatever retirement age is typed, so a later last day moves the retirement year (`stopsWorkingYear`). A job with no last day stops at the typed age. The months worked in it are paid as wages (`work-pay.ts`), after year 0 each contribution counts the same months of its own job (`partYearFields`), and the draw is taxed on top of the wages.

The first year of a plan is a part year: it counts the months left from the start date.

**Not drawn.** In the year the last person stops work, the months worked count their pay as covering the budget. A shortfall in them is not drawn.

**A retirement year** is `runDecumulationYear`. It calls named stages in order; ARCHITECTURE.md lists all of them. In short:

1. The year's settings (`override-resolution.ts`), and which account parts can be drawn.
2. Each owner's required withdrawal (RMD).
3. The tax tables, grown to the year.
4. The after-tax need: the spending strategy's figure (`spending-strategy.ts`), with Social Security taken off and any Medicare surcharge (IRMAA) added. A lump sum for a Retirement brokerage pays that need first (`lumpSumsPastNeed`). The exception is a strategy that sizes the withdrawal from the balance: there it lands whole, unless "Social Security comes out of this amount" is on.
5. The withdrawal that meets the need after its own tax (`withdrawal-solver.ts`).
6. The routing: which accounts the withdrawal comes from (`withdrawal-routing/`). Bracket Filling is the default. The required withdrawals are taken first.
7. The year's tax, priced on what was drawn.
8. A Roth conversion, when one is set; then the tax is priced again.
9. Savings-goal draws come out of Portfolio money. The Medicare check runs.
10. Any unmet need is recorded, and money past the need is reinvested. (The extra from a required withdrawal is reinvested before step 8.) Then the parts grow and the year's row is built.

`assessPlan` (`src/lib/pure/retirement/plan-outcome.ts`) judges the finished run: does retirement money last, and is every year's spending met.

### 5. How the Simulation reuses the loop

The Simulation is the same loop, run many times with random returns. It adds no second engine.

- The page calls `projection.computeSimulation`. The service is `computeMonteCarloProjection` (`src/server/services/simulation/monte-carlo-projection.ts`).
- It builds the same engine input as the Projection. It adds the asset classes, their correlations and the profile's glide path.
- `calculateMonteCarlo` (`src/lib/pure/simulation/monte-carlo.ts`) runs the trials. For each trial, `trial-run.ts` draws a return for every year, and an inflation shock when that setting is on. It replaces `returnRates` and `inflationShocks` in the input and calls `calculateProjection`.
- The trials run off the server's main thread, in `src/workers/monte-carlo-worker.ts`. The worker is a bundle of the same pure code.
- The result holds each year's balance at several percentiles and the success rate: the share of trials `assessPlan` passes. One bar judges it, `SIMULATION_CONFIDENCE_THRESHOLD`.

Every Simulation of every plan draws on one seed, `SIMULATION_SEED`. The same plan always gives the same rate, and two plans face the same simulated markets, so their rates differ by the change and not by luck. The trial count is the saved Trials, or `SIMULATION_DEFAULT_TRIALS`.

The run is cached in `projection_cache` (`sharedSimulation`, in `shared-simulation-run.ts`). The page, the strategy comparison and the strategy analysis read one run of the household's plan. The comparison's other strategies run at the same trial count, behind the page's run.

**One growth choice.** The Retirement Profile's growth choice sets both runs. The Fixed-return plan grows at the choice's rate for each age, and the Simulation's returns swing around the same rate. With the swings at zero the two match. A profile that has no choice yet has no plan and no Simulation: the Retirement page asks the question, and other pages show a dash.

### 6. How the headline reaches the page

A headline is built once, on the server, as a **reading**: a figure with the state of the run behind it. The plan's verdict is its own reading, `getPlanVerdict`, and the same tiles read both.

1. `planRuns` (`src/server/services/readings/plan-run.ts`) runs the Fixed-return plan. It only peeks at the cached Simulation; it never starts one.
2. `nestEggReading` (`services/readings/nest-egg.ts`) hands both to `nestEggReadingOf` (`src/lib/pure/retirement/nest-egg-reading.ts`). That function chooses what leads: the simulated median when a current Simulation exists, else the Fixed-return plan's figure.
3. `projection.readings.getNestEgg` (`src/server/routers/projection/readings.ts`) serves it.
4. `useNestEgg` reads it, and `ProjectionHeroKpis` (`src/components/retirement-projection/projection-hero-kpis.tsx`) shows the tile.

The Dashboard and the chat call the same query, so they show the same number.

### Where today's design makes the path long

A typed salary crosses many files and changes shape many times before it reaches the tile. These are the places a reader gets lost. Most have an entry in [Not true yet](#not-true-yet).

- **The payload builder.** `buildEnginePayload` does three jobs in one function: it picks the profile, builds the engine's input, and builds extra fields the pages read. Nothing separates the engine's fields from the page's until near the end.
- **One-person and two-person fields.** `ProjectionInput` (`engine/types/projection-result.ts`) has dozens of fields, most optional. With one earner it uses `salaryPersonId`; with two, `salaryByPerson`. With one person it uses `socialSecurityAnnual` and `ssStartAge`; with two, `socialSecurityEntries`. A couple with one earner uses one of each. A person's age has several copies. The engine branches on `hasPerPersonSalary` in many files.
- **Two contribution paths.** One `if` in `contribution-slots.ts` picks. The first year reads the paycheck's totals. Later years read the specs, so a household with none entered saves nothing: a Retirement Contribution Cap only holds saving down.
- **Limits applied in three places.** On the pages (`capForRequest`), in the payload for each later year that differs (`profileYearSteps`), and in the engine every year (`capSpecs`). The rule itself is shared.
- **Long argument lists in the working year.** Its stages pass many positional arguments. The retirement year's stages pass one named object, which is easier to follow.
- **Many words for a part year.** "Year 0", "part year", "split year", "work months", "pro rate" and "first-year fraction" name parts of one idea.

## Accounts, parts and owners

**Data.** An account is in three tables, for three jobs:

- `performance_accounts`: the tracked account. It holds the institution, the account type, the owner, a cost basis and a parent category.
- `portfolio_accounts`: one row per **part** of an account in one snapshot (`portfolio_snapshots`). A part is a tax side or kind with its own owner: Roth, Traditional, employer match, rollover.
- `contribution_accounts`: a paycheck contribution, linked to its tracked account by `performance_account_id`.

There is no table of parts. `snapshotAccountKey` (`src/lib/pure/accounts/portfolio.ts`) builds a part's identity from the tracked account, tax type, kind and owner. One tracked account can hold two people's parts, and each part is handled on its own.

Every account has a **parent category**: Retirement or Portfolio. Retirement money funds retirement. Portfolio money never does: the Projection never spends it on living costs, and no retirement answer counts it. It does pay for savings goals and planned brokerage withdrawals. Read the category through `isRetirementMoney` and its sibling predicates in `src/lib/config/account-types.ts`. Only a brokerage account can be Portfolio money. A 401(k), 403(b), IRA or HSA is always Retirement money, whatever a save sends (`parentCategoryFor`). A brokerage account has no category of its own, so creating one asks, with no default (`categoryForNewAccount`).

**The one calculation.** There is none of its own. `ACCOUNT_TYPE_CONFIG` in the same file declares how each account type behaves: its limit group, tax sides, catch-up ages, labels and colours. Code reads those fields and never compares against a type's name. The engine tracks each part as an `IndividualAccountInput` and credits, grows and draws parts in `engine/individual-accounts/`.

**Odd today.**

- Some config fields mark exactly one account type, such as where extra money lands and which type pays a Roth conversion's tax. A new account type is one config entry only when it behaves like an existing one. New tax behaviour is engine work.
- The engine prices every Retirement brokerage's gains at one basis ratio.

## Contributions and limits

**Data.** The contribution rows and profile values from step 1. The yearly limits are tax data, in `contribution_limits` by year and key.

**The one calculation.** `capContributionsByLimitGroup` (`src/lib/pure/contributions/contribution-caps.ts`) holds a person's contributions to their limits. It knows these things:

- the limit group: a 401(k) and a 403(b) share one limit;
- the age at December 31, for catch-ups;
- the family HSA limit that a couple shares, and the months an HSA covers, up to the month that person's Medicare starts (blank in Settings → People: the month they turn 65);
- the IRA's limit to pay: the person's own from every job held in the year, plus the spouse's unused pay on a joint return;
- the money in so far this year, and what the plan still brings.

**One rule for the room.** Room is the limit, less the money in so far, less the money planned on the paychecks left. Only the money to come gives way. Money in that is over the limit by itself shows as over. Contributions, Paycheck, the save check, Auto Maximize and the Projection's first year all read it.

The money in is the one figure below ("Money in so far this year"). `loadKnownYear` (`src/server/services/contributions/known-year.ts`) reads it, and `yearSoFar` (`year-so-far.ts`) splits it among the contributions. It counts an ended job's money, and the money in an account whose contribution is switched off. It counts the bank feeds for every viewer, so a limit is the same for everyone. Where nothing is recorded, it is the plan on the checks paid. A Projection run from an older snapshot reads the plan too.

It doesn't check the total limit on employee and employer money in one employer's plan (415(c)). Only the after-tax room reads that limit (`after-tax-room.ts`).

`resolveIrsLimit` (`irs-limits.ts`) reads a limit with the age's catch-up. Every stored tax year has every limit, so a missing one is an error, never $0 or no limit.

The employer match terms sit on the contribution row, and a Contribution Profile's entry can replace them. The match is worked out in `employer-match.ts`, in the same folder. In the Projection, a year's match goes to the account whose contribution earns it (`engine/individual-accounts/contributions.ts`). It always goes to the Traditional side; a Roth match isn't covered. On a stock plan the typed percent is the plan's discount off the share price, so it is worth paid × d ÷ (1 − d). The account type says which (`employerContribKind`), by the contribution's own sub-type or else its tracked account's (`contributionSubType`).

When a contribution account is created already linked to a tracked account, inactive rows are made for the account type's other tax sides. Linking an existing one later makes none.

**Money in so far this year.** Each account has one figure (`src/lib/pure/contributions/money-so-far.ts`, built by `loadLiveContributions` in `src/server/services/investments/live-contributions.ts`). Contributions, the Dashboard, the fill suggestions and this year's contribution rates (Net Worth's, and Compare Years' savings rate) read it.

- **What is recorded.** The year record's figures, and the deposits its bank feed sent after the record's day. `account_performance.figures_through` holds that day, one per record. Typing contributions sets it to today, and a fill to the day the fill runs through. Changing only a withdrawal, a transfer or a fee leaves it. Closing the year sets December 31. Blank means nothing is recorded.
- **Then the plan.** The planned contributions on the paychecks and months after that day, or after the feed's latest transaction when that is later, through today (`plannedSince`). This part is marked "estimated".
- **The year-end** is the money so far and the plan after today. A once-a-year amount still brings what isn't in yet, through December 31. Once the year has ended, it is the money so far, or the plan when none of it is recorded.
- **A contribution linked to no account** has its plan so far, estimated. It reads "Not recorded" when it is a once-a-year amount, or when the household tracks an open account of the same type it may be in: the same person's or a joint one. "Not recorded" adds nothing to a total, and the total carries its accounts' marks (`marksOfTotal`).
- **A contribution switched off, or an ended job's,** keeps a line for the money its account already holds, when nothing else pays into that account. The line shows in Year-end and Year to date. Projected is the current jobs' year, so it has no such line (`cardsIn`).

The amounts on Performance, Net Worth and Historical are the record alone.

**The three views** (`view-mode.ts`, the header's buttons) each answer one question, with the same meaning for every account:

- **Projected:** what am I set up to save? Today's rates and pay on all of the year's checks, held to the yearly limits, whatever is in so far (`projected` in `cap-request.ts`). An ended job's plan takes room under the new job's limit. The savings rate is that money over that pay.
- **Year-end:** where will I land? The money in, and the plan after today.
- **Year to date:** where am I now? The money in.

Pay follows the same three questions (`household/income-by-view.ts`), on the Dashboard's Household Income card, Paycheck's year panel and What-If's take-home:

- **Projected** counts every job held today, each from its start to its last day or December 31. Two jobs at once both count, and one person's 401(k) limit holds them together.
- **Year-end** counts every job of the year, one that ended or starts later included.
- **Year to date** counts the paychecks all of them have paid.

So with an $80,000 job left on June 30 and a $100,000 job from July 1, Projected reads $50,000 and Year-end $90,000.

**A picked tax year** (Paycheck, What-If and Taxes) counts that year's own jobs, checks, contributions and limits. It is read on one day (`yearReadOn`): a later year on its January 1, before any check, so Year to date is $0 on 0 checks; an earlier one on its December 31, with every check paid and the money Performance recorded. Projected counts the jobs held that day. In the same example, 2027 reads $100,000 in Projected and Year-end.

Take-home and tax read the view's own contributions. Each job's checks are priced once per view (`jobPayYear`): on today's plan, on what the year puts in, and on what the paid checks took. Projected's income tax (`projectedTax`) is the same return, on the jobs held today and their plan. Year-end's (`householdTax`) is the tax really owed. Year to date shows what was withheld. The Taxes page, a year's close, the Roth IRA lines and the Projection's first year always read the real year. A What-If can't change what is already paid, so its Year to date is the real pay and contributions.

The room under a yearly limit counts the money in, in every view (`limitMoney`). So a card can show $24,000 a year at today's rate beside a bar that has counted $8,250. What-If's yearly contributions are Contributions' own total in the view, Portfolio money always counted, and a Paycheck row's employer match follows the view. So do the Brokerage page's direct contributions; its year-by-year table is the Projection's in every view. Paycheck's "used" and Auto Maximize lines are about the room, so they don't. The Retirement card's room is the milestones' (`householdLimits`): each limit less that money, an ended job's included.

**Judged on a full year.** Budget & Spending, Milestones and the Financial Checkup compare with a yearly budget or goal, so the buttons don't change them. All three ask for a full year at today's rate (`isFullYear`), and so does the Dashboard's Readiness: the jobs held today as if held from January 1 to December 31 (`fullYearJobs`), on today's contributions, with no money in counted. For anyone who didn't change jobs, that is Projected. In the example above it reads $100,000, because the budget beside it is a whole year's too. Someone with no job today has no income to compare with.

**The year's pay reads the money in.** Year-end's take-home and tax, and the take-home a year's close records, take each limited contribution's money so far plus what the paychecks left bring, spread evenly over the year's checks. All of a 401(k)'s or 403(b)'s own money came from a paycheck. An HSA or IRA paid through payroll can also hold money from the bank, and the record doesn't say which is which. So Ledgr counts as from pay at most what the plan has for the checks paid, an ended job's too, and the rest as from the bank (`fromBank`). That part never lowers take-home, and the return deducts it by its own rules. When a job's contribution to the same account is now off or at $0, what its checks took isn't known, and all of the money counts as from pay. No earlier amount is stored, so after an amount is lowered during the year, what the checks took above today's amount counts as the bank's. A close on December 31 or later records the take-home of an ended year, so a once-a-year amount counts what was recorded. The plan verdict it records is the Retirement page's of that day, with the Simulation that page ran. On December 31 itself that page still counts the plan.

**Odd today.**

- When nothing is recorded and no bank feed is linked, the money in so far is an estimate at today's rate. Raising the rate late in the year raises that estimate too.

## Performance, snapshots and closing a year

**Data.** Two records hold the facts:

- **Balances.** A snapshot (`portfolio_snapshots` with its `portfolio_accounts` rows) is what each part held on a day. It is typed, or filled from a bank feed the user accepts. An account linked to pull from the budget app takes that app's balance when the snapshot is saved.
- **Flows.** `account_performance` holds one row per account and year: beginning, contributions, employer money, withdrawals, rollovers, fees, gain and ending.

Around them sit stored totals. `annual_performance` holds a row per category and year, and a Portfolio row, each with lifetime totals. `net_worth_annual` holds one row per closed year. `year_close_records` holds what the plan and pay said on the day of the close. `account_basis` holds Roth basis by account, person and year.

**The one calculation.** The return is `computeReturn` (`src/lib/pure/investments/returns.ts`): gain over the year's starting balance plus half its net flows. Everything else is sums.

**Code.** Saving a snapshot is `createPortfolioSnapshot` (`src/server/services/net-worth/snapshot-write.ts`). It also makes the missing year records, copies each account's total to its record and rebuilds the category rows (`performance-rollups.ts`). Typing flows is in `src/server/routers/performance/year-records.ts`. Closing a year is `finalizePerformanceYear` (`src/server/services/performance/finalize-year.ts`). One close makes the year's missing records, marks its rows, starts next year's, writes the `net_worth_annual` row and writes the close record. The page's rows are built in `src/lib/pure/investments/performance-annual-rows.ts`.

**Year records.** An account has a record in every open year whose last snapshot lists it (`src/server/services/performance/year-records.ts`, rules in `src/lib/pure/investments/year-records.ts`).

- The open years run from the one after the last closed year to this year. With none closed they start at last year, the oldest a close has figures for.
- A new record begins at the account's ending in the year before. Without one, it begins at the last snapshot before the year; an account that snapshot doesn't list begins at $0. With no snapshot before the year, it begins at the account's own first balance in it. Until someone types into the record, that beginning follows the snapshots as they are corrected or added. Money in, withdrawals, fees and gain start at $0.
- "+ Add account" on New Snapshot asks whether the household had the account before the snapshot's year or opened it in that year, where the answer matters (`yearStartQuestion`). Had it before: the year begins at the account's first balance, so adding it is no gain. Opened that year: it begins at $0. The beginning itself is the answer: for an account added during the year, a $0 beginning stays $0 and any other follows its first balance. Update Performance offers the other start in one click.
- While a year is open, and when it closes, the next year's records begin at its endings. A typed record that balanced stays balanced.
- The year Performance is on is the first open year with a record. It is worked out on each read. The stored `is_current_year` mark is no longer read.
- Until someone types into one of a year's records, that year has balances alone (`untypedYears`). Performance shows its money in and out, fees, gain and return as "—", and the lifetime totals too while no year has any. Net Worth, Compare Years and Benchmarks leave them out as missing. Once one figure in the year is typed, the rest of its $0s are real.
- An account marked closed gets no new record. A closed year, and any year before one, never gains a record: an account left out of it stays out.
- Before any year is closed, a year whose last snapshot is deleted loses its records, unless someone typed into one. An account can be deleted while its records are open and nobody typed into them.

**Odd today.**

- One typed ending balance is stored in many places, and "is this year closed" in several. An edit to a closed year is carried into every later year's lifetime totals in the same transaction.
- The Performance page already rebuilds an open year's category rows from the account rows on every read. A closed year's category row is trusted as stored and can differ from its accounts.
- A closed year keeps the split by tax type that was recorded at its close.

## Net Worth and the home

**Data.** Net worth has six parts: investments, cash, the home, other assets, the mortgage and other debts.

- Investments are the latest snapshot's total.
- Cash comes from the linked budget app's accounts, or is typed (`getEffectiveCash`, `src/server/services/budget/account-balances.ts`).
- The home's value is stored on its loan, in `mortgage_loans`. `home_improvement_items` and `property_taxes` hold the home's yearly facts.
- `other_asset_items` and `debts` hold the rest.

**The one calculation.** `calculateNetWorth` (`src/lib/pure/net-worth/net-worth.ts`) adds the parts, at the home's market value and at its cost. The mortgage's schedule, payoff date and refinance comparison are `calculateMortgage` (`src/lib/pure/debts/mortgage.ts`).

The history is one reader, `buildYearEndHistory` (`src/server/services/net-worth/year-end-history.ts`, rows in `src/lib/pure/net-worth/year-end-rows.ts`). A closed year starts from its `net_worth_annual` row. The current year is built live. Historical, the trend, Compare Years and the milestones read it.

**Odd today.**

- **A home with no mortgage counts as $0**, because the value has no place to live without a loan row.
- `net_worth_annual` is not the single source for a closed year. The reader prefers the account rows for the investment total, the loan's schedule for the mortgage, and the property-tax table for that figure. Some of its columns have no reader.

## The budget and the two budget apps

**Data.** A Budget profile is a row of `budget_profiles` with its column labels. A column is one spending level. Each `budget_items` row holds one amount per column, as a JSON array. A column is identified by its position, so removing one renumbers every stored reference (`shiftStoredColumnSettings`). The active Budget profile is a flag on the row. The active column is the app setting `budget_active_column`. Each stored column setting has one use: today's budget, the emergency fund or the Retirement budget. Don't add another.

The Retirement budget is chosen on the Retirement Profile: a Budget profile and column, or a typed yearly amount (`resolveRetirementBudget`, `src/lib/pure/budget/retirement-budget.ts`).

**What a line counts as.** `counts_as` on a budget line is one of the 12 categories of Dave Ramsey's budget forms, "not compared", or empty until somebody sorts it. The Dashboard's Budget & Spending card adds the lines up by it (`budgetByCountsAs`) and compares each share of take-home pay with his range (`src/lib/config/counts-as.ts`). It is set on the Budget page, per line or for a whole category, or in its sorting section, which suggests one from the line's name (`suggestCountsAs`) and saves only what is accepted. The category's name plays no part in the figures, so renaming one, here or in the budget app, changes nothing. A line linked to a contribution isn't counted: the contribution is.

Savings goals are in `savings_goals`, with monthly balances, planned transactions and per-profile funding beside them. The emergency fund is the goal marked as one.

**The one calculation.** `calculateBudget` (`src/lib/pure/budget/budget.ts`) totals a column. `computeBudgetAnnualTotal` turns it into a year. A budget line linked to a contribution takes its amount from that contribution, held to the IRS limits, not from the stored array (`resolveLinkedBudgetItemAmounts`). Monthly take-home is `netMonthlyTakeHome` (`src/lib/pure/paycheck/monthly-take-home.ts`). The Savings page's figures are `computeSavingsSummary` (`src/server/services/savings/summary.ts`).

**The budget apps.** YNAB and Actual Budget both implement one interface, `BudgetAPIClient` (`src/lib/budget-api/interface.ts`). What they return is cached in `budget_api_cache`. Links say what maps to what:

- A budget line to a category (`budget_item_category_links`), each with a direction.
- A savings goal to a category (`savings_goal_category_links`).
- Cash, assets, debts, the mortgage and investment accounts to budget-app accounts, as JSON on `api_connections`. An investment account sends its balance; everything else reads the budget app's (`linkDirection`). A link to one owner's part of a shared account holds that owner's id.

`syncAll` (`src/server/services/sync/sync-all.ts`) pulls. Pushes send budget amounts (`budget-amounts-sync.ts`), savings targets (`savings-goal-push.ts`) and investment balances (`budget-api-push.ts`). A sync runs from a button, or from the browser when the cache is stale. One conformance test runs every client method against both apps.

SimpleFIN, the bank feed, is separate (`src/server/services/sync/simplefin/`). It syncs once a day. It stores balances, holdings and transactions as sent, except that the merchant on HSA medical spending is removed. It only suggests fills that the user accepts.

**Odd today.**

- Columns and the synced profile are stored as positions and loose ids.
- A link saved by an older version can hold another direction: "push" on an asset or a home, which never sent anything, or "both". It stays until the bridge release or a click in Settings.

## Profiles and Plans

**Data.** There are four kinds of profile. Only the active one of each kind counts. There is no default profile outside the tables.

- **Salary** and **Contribution** profiles: the JSON maps from step 1.
- **Budget** profiles: above.
- **Retirement** profiles: `retirement_profiles`, with `retirement_settings`, each person's rows and the glide path. They hold ages, the spending strategy, the Retirement budget pick, the tax year and the withdrawal settings.

The active Salary, Contribution and Retirement profile ids are app settings (`src/server/data/active-profile.ts`). A **Plan** is a row of `scenarios`: a name and four profile ids. Applying a Plan makes its profiles the active ones (`applyPlan`, `src/server/services/profiles/plans.ts`).

**Changes by year** are settings that change from a year onward and stay until the next change. A lump sum is the exception: it happens once, in its year. The panel (`src/components/retirement-projection/overrides/`) offers six, and a seventh choice, "Back to profile settings", that ends them:

- the retirement contribution cap: the most of pay that goes to Retirement accounts;
- a lump sum;
- a salary change or a switch of Contribution Profile;
- the Retirement budget;
- the Roth conversion bracket;
- account routing, for withdrawals.

They are stored in three tables: `projection_overrides`, `retirement_salary_overrides` and `retirement_budget_changes`. In the engine, `override-resolution.ts` turns contribution and withdrawal changes into a year's settings. Salary, Contribution Profile and Retirement budget changes are read in `projection-year-handlers/context.ts`, and lump sums in `lump-sum-targets.ts`.

**What-If** is the Profiles page's sandbox. Its edits live in the browser only and are sent with each query. `applyActiveSalary` and `applyContribActiveFields` lay them over the active profiles.

**The one calculation.** There is none: profiles are data. The work is deciding which one applies. For a Projection run that happens in `fetchRetirementData`, `applyProfiles` and the first part of `buildEnginePayload`.

**Odd today.**

- `retirement_settings` has one row per person per profile, but most of its columns are household-wide. The copies can disagree, so the code picks the primary person's row.
- Two of the three Changes by year tables are household-wide. A lump sum added while looking at one Plan is in every Plan. A Retirement budget change is not.
- The engine's resolver accepts more by-year fields than any screen can set.
- The active profile ids and the JSON maps have no foreign keys. Deletes clean them up in code.
- With no Retirement budget chosen, the plan uses the active Budget profile. If there is none, or it adds up to $0, there is no Projection and no verdict: the page asks for a Retirement budget. The amount can be typed with no Budget profile. A typed $0 counts as an answer.

## The readings layer

**Data.** None stored. A reading is a `ReadingEntry` (`src/server/readings/define.ts`), listed in `src/server/readings/registry.ts`.

**How one is built.** Take the nest egg from step 6. It has a service that gathers the runs, a pure function that decides, and a query. It also has an entry file, a meaning file, a hook and a component. The entry (`src/server/readings/entries/`) names the figures and the chat tool. The meaning (`meanings/`) says what each figure is and names its CALCULATIONS row.

**Who reads them.** Pages and the Dashboard, through `projection.readings`. The chat, whose `page` tool has one topic per reading. `scripts/gen-figures-doc.ts`, which writes FIGURES.md from the registry. `pnpm check:readings` checks that each reading has a chat topic or a listed gap, a contract test and a marked card.

**Odd today.**

- A reading carries the headline and a sentence, not the year's rows. To trace a number, read the Retirement page's year table, which reads the engine's rows directly.
- The Retirement hero also builds the nest egg itself. It shows its own figure under a person filter or when the reading is from another run.
- About half the readings are called by no page. They exist for the chat and FIGURES.md.

## The chat

**Data.** Conversations are not stored; they live in the browser until the panel closes. The server keeps a daily usage count. The API key is stored encrypted in `api_connections`.

**How it works.** The route is `src/app/api/chat/route.ts`. `answerQuestion` (`src/server/chat/answer.ts`) lets the model look things up, up to the admin's limit, then answer in its own words. Its instructions (`instructions.ts`) list the pages, the tables this person may query, the day, and the days spending is known for. The model is called through `src/lib/anthropic/client.ts`.

There are four tools (`src/server/tools/`), and each runs as the signed-in person. A tool whose procedure is not a query is refused when the tools load, so the chat cannot write household data.

| Tool            | What it gives                                                                       |
| --------------- | ----------------------------------------------------------------------------------- |
| `page`          | A page's own answer, by topic: one topic per reading. For anything Ledgr works out. |
| `query`         | One SELECT over copies of the household's tables. For everything else.              |
| `try_plan`      | The saved plan beside the same plan with changes, at fixed returns.                 |
| `explain_ledgr` | The bundled docs.                                                                   |

**How a query is kept safe** (`src/server/services/household-query/`).

- `stored-tables.ts` and `shaped-tables.ts` list what can be read. A new table, a key, a sign-in, a note or a memo is unseen until someone adds it. A viewer's chat reads the same tables as an admin's.
- Only the tables a query names are read, through the app's own database code, so SQLite and PostgreSQL installs answer alike.
- The query runs over those copies in a separate Node process, started with `--permission` and no environment. It can't open a file, a program or a connection, and SQLite is told to allow only reads. It is stopped at 5 seconds or 256 MB, and one query runs at a time.
- Older years are fetched from the budget app before the query takes its turn (`older-years.ts`), so a slow app holds up no other query. One question's queries wait at most 60 seconds for them in all, then get the synced years, and the model is told the rest didn't come in time. People asking for the same years at once share one fetch.
- Account-number-like digits are masked before anything is sent.

A year before the first spending in the budget app reads as not known, never $0, whatever else the app holds from it (`firstSpendingDay`).

Nothing checks the answer's figures. The panel lists what was looked at, with each query, under "What I looked at".

The bundled docs are `src/server/tools/generated/chat-docs.json`. `scripts/gen-chat-docs.ts` builds it from GLOSSARY.md, CALCULATIONS.md and the in-app Methodology and Help text. `pnpm docs:verify` fails when it is stale.

## Sign-in and roles

**Data.** `local_admins` holds a local admin's email and password hash. Other people sign in through an OIDC provider (Authentik) when one is configured. Sessions are signed tokens that end four hours after sign-in.

**How it works.** There are two roles (`src/lib/config/roles.ts`): an admin edits, a viewer looks. `src/server/trpc.ts` defines three kinds of procedure: `publicProcedure`, `protectedProcedure` (any signed-in person) and `adminProcedure`. Every mutation is an admin's, but for the few that `tests/routers/permission-sweep.test.ts` lists with their reason. The pages ask `isAdmin` from the same file.

A local admin is always an admin. Someone who signs in with Authentik is an admin if they are in the Admin group, and a viewer if they aren't. The role is read once, at sign-in, and Ledgr stores nobody who signs in that way. So Settings → Access Control names the group, not the people.

The first admin is made by `settings.createLocalAdmin`, a public procedure. It runs only while `firstRunState` (`src/server/data/first-run.ts`) says an admin is needed, and only with the setup code. One is needed while no local admin exists, unless Authentik signs people in to a household that has a person in it. That code (`src/server/data/setup-code.ts`) is made and logged whenever `firstRunState` finds an admin is needed, from the server's start on. It lives in memory: a restart makes a new one, and it works once. Nothing but the log shows it. The answer is worked out from what is stored now, so Reset all data on an Authentik install offers a first admin again, behind the code.

Only an admin exports, imports or restores a backup, and none of them changes who can sign in (`src/lib/db/backup/installation-rows.ts`). A backup holds no local admin, and a restore keeps today's Authentik group names. A backup restored onto a new server brings no sign-ins with it: that server's own first admin, or its Authentik Admin group, runs it.

**Odd today.**

- The first-admin step is the only code that creates a local login.

## The two databases, migrations and backups

**Data.** Ledgr runs on SQLite or PostgreSQL. `DATABASE_URL` picks: a `postgres://` address means PostgreSQL, anything else means SQLite. The schema is written once, for PostgreSQL, in `src/lib/db/pg/`. `scripts/gen-sqlite-schema.ts` generates the SQLite copy; never edit it by hand. Differences between the two stay in `src/lib/db/compat.ts`.

**Stored JSON.** Each JSON column has a schema in `src/lib/db/shapes/` and a reader in `src/lib/db/stored-*.ts`. A reader checks the stored value against its shape. Today it reads leniently: a value it cannot read is kept, noted, and left out or defaulted, and reading never rewrites it.

**Migrations.** Each database has its own folder, `drizzle/` and `drizzle-sqlite/`, with the same tags. The first migration is a squashed baseline. At startup `db-migrate.ts`:

1. Refuses a database from a newer Ledgr, and one older than the baseline. The message names the release to start first.
2. Takes a backup, and refuses to migrate without one unless the operator sets `LEDGR_SKIP_PREMIGRATION_BACKUP=true`.
3. Runs every pending migration in one transaction, and checks the schema before it commits.
4. Reconciles the shipped tax data ([Tax data by year](#tax-data-by-year)).

A migration that rewrites data runs a **converter**: a function in `src/lib/db/migrate/`, registered by migration tag in `MIGRATION_CONVERTERS`. The one exception is a change that must happen once, because the same value chosen later is meant: it is the tag's SQL, plus a restore step for backups from before the tag. There are two: `clearZeroSocialSecurity` in `backup-transforms.ts`, for tag 0013's stored $0 of Social Security, and `fillCountsAs` in `restore-counts-as.ts`, for tag 0019's "Counts as" on each budget line.

**Backups.** An export is one JSON file: a schema version (the newest migration tag), the source database kind, and most tables (`exportBackup`, `src/lib/db/backup/version-logic.ts`). Caches, the change log, saved versions, the request log and fetched tax-data files are left out (`EXCLUDED_TABLES`). An import runs `transformBackupToCurrentSchema` (`backup-transforms.ts`), which walks an older backup up through every converter. A saved version inside the database (`state_versions`) is restored through the same walk.

**Two rules that guard stored data, until the stop at v0.13.0.**

- **What a converter can decide by.** A converter runs again on every restore, so it must write nothing when run on its own output (`tests/db/converter-replay.ts`). It decides by structure, such as a missing column, key or row, or by a value from a fixed list. It never infers a unit, or "already converted", from the size of a number. It reads only its own tables and its own constants (Social Security's shares by claiming age are law, so the v0.12.2 converter reads the engine's in `lib/config/social-security.ts`), and deletes by an explicit list. Rows it cannot convert make it refuse (`converter-refusal.ts`): the upgrade changes nothing and names the rows.
- **A backup's closed-set values.** A restore or import checks every text column that holds a value from a fixed set, before it writes anything (`src/lib/db/backup/closed-set-columns.ts`). A value outside its set takes the column's default where one is named, with a note. In any other column it refuses the whole restore, and today's data stays. A link whose parent row the backup lacks is cleared where a delete would have cleared it (`restore-dangling-links.ts`).

**Locks.** Write transactions run one at a time, on both databases. On PostgreSQL each takes the household's one lock as its first statement (`src/lib/db/household-lock.ts`); SQLite queues them (`sqlite-transactions.ts`). So two people saving at the same moment wait for each other for a few milliseconds, and for the length of a restore or an import, which first waits for a running backup to end. A page view never waits for the lock. A backup or a saved version reads one snapshot and doesn't take it. A read-merge-write of stored JSON happens in one transaction and reads its row under the row's own lock (`src/server/data/lock-row.ts`), so a single-statement save of that row waits too. Nothing fetches inside a transaction.

**Odd today.**

- Most converters can no longer run on a live upgrade. They exist to restore old backups.
- A few tables and columns have no reader or writer.

## Tax data by year

**Data.** `tax-data/us-federal/<year>.json` holds one year's figures: contribution limits, the income tax rate table, capital gains brackets, Medicare surcharge tiers and the poverty line. Each figure names its source. `tax-data/us-federal/index.json` holds a data version. [`tax-data/README.md`](../tax-data/README.md) says how to add a year.

At every start, `reconcileSteps` (`src/lib/db/migrate/reference-reconcile-core.ts`) loads the files into the database: `contribution_limits`, `tax_brackets`, `ltcg_brackets`, `irmaa_brackets`, `fpl_by_household` and `tax_params`. A shipped row older than the files' data version is updated. A row an admin edited is marked as the user's and is skipped. A stored year the files don't have gets each limit it lacks from the nearest shipped year, marked as carried forward.

**A year is whole.** `missingFigures` (`src/lib/pure/tax/whole-tax-year.ts`) names the figures a year lacks: every limit Ledgr knows, and each filing status's withholding, capital gains and Medicare surcharge tables. In Settings, "+ Year" copies every figure, a figure is edited in place, and a year is deleted whole. A save that would leave a year without a figure is refused and names it. So calculations don't handle a missing limit.

**The one calculation.** `withholdingTablesFrom` (`src/lib/pure/tax/withholding-tables.ts`) derives each withholding table from the rate table and the standard deduction. Nobody keys a withholding table by hand. Withholding reads it. The year's income tax, on Taxes and in the Projection, reads the rate table itself (`incomeTaxOn` in `src/lib/pure/tax/rate-tables.ts`), so editing a withholding table changes withholding only. The rate tables stay in the files: `incomeTaxRateTables` (`src/server/services/tax/installed-tax-files.ts`) reads them. A year added by hand reads the newest one before it. `resolveTaxYear` picks the Projection's base year: the profile's tax year, else the newest. A plan year before it reads its own stored year. A table missing from a year comes from the nearest complete year. The Paycheck reads the calendar year (`resolvePaycheckTaxParams`).

A year past the newest file is grown from it. Brackets, the standard deduction and the surcharge tiers grow with inflation (`year-tax-tables.ts`, `bracket-growth.ts`). Contribution limits grow at their own rate.

Law figures that are not indexed (the tax thresholds on Social Security, the required-withdrawal table, penalty ages) are constants in `src/lib/config/`, each with its citation.

An install can also fetch a signed tax-data file between releases (`src/server/services/tax/tax-data-sync.ts`). It is off by default, and an admin approves each update.

**Checks.** `tests/fixtures/irs-published/` holds the same tables keyed by hand from the IRS documents. A test compares every cell.

**Odd today.**

- A year added by hand in an earlier version can lack a tax table. It then reads the nearest complete year's.
- Grown limits are not rounded to the IRS's steps.

## Demo mode

**Data.** Five made-up households in `src/lib/demo/profiles/`.

**How it works.** `requestDataSource` (`src/server/data-source.ts`) decides, per request, whose data is read: the household's, a demo profile's or none. The demo runs only as its own server: `DEMO_ONLY=true` makes the whole server a demo, with no sign-in. A household install never opens one: `/demo` answers 404, the demo's procedures refuse, and a leftover demo cookie is ignored.

On the demo server, choosing a profile sets a cookie for a day. `demoOnlyGuard` in `src/server/trpc.ts` refuses every mutation except the demo's own. API routes outside tRPC check the variable themselves.

On PostgreSQL each demo profile gets its own schema, built from the seed (`src/server/services/demo/demo-schema.ts`). A middleware points the request at it. Everyone viewing a profile shares that schema.

**Odd today.** Choosing a profile needs PostgreSQL.

## Ledgr's own rules, by area

Some rules come from no law. Ledgr chose them. This part states each one as the code follows it today, so a CALCULATIONS row can name it. A line marked **Changes** has an entry in [Not true yet](#not-true-yet).

### Retirement money and Portfolio money

- Every account is Retirement money or Portfolio money. A row with no parent category counts as Retirement money (`isRetirementMoney`).
- Retirement answers read `retirementBalance` only (`scopedBalances`, `engine/balance-utils.ts`). That covers the spending strategies, depletion, the verdict, the Simulation, Coast FIRE and the nest egg.
- `allAccountsBalance` is for net-worth views only: the FI milestones and Money Guy's checkpoints by age. A lint rule holds the list of readers, and `tests/pure/retirement/retirement-scope-invariance.test.ts` proves it.
- Money never crosses categories. Reinvested required withdrawals go to Retirement brokerage parts. The brokerage ramp and Portfolio lump sums go to Portfolio parts.
- Brokerage goals and planned withdrawals draw only from Portfolio brokerage accounts.
- Traditional money is always Retirement money, so a required withdrawal never touches Portfolio money. It is paid from its owner's own accounts and never spills to a spouse (`enforceOwnerRmds`).
- A working year's draw covers spending only. Saving paid from the bank (an IRA, a brokerage account) and all Portfolio saving come from the pay left after spending. When that doesn't cover them, each is cut by the same share, and what is skipped gets a warning (`gap-year-saving.ts`). Retirement saving taken from the paycheck goes on.
- One judge decides whether a plan works: `assessPlan`. Unmet spending under $50, or under 1% of the year's need, counts as met.
- Social Security is one amount per person, at full retirement age, typed in today's dollars. It is adjusted for the claiming age and feeds the spousal benefit. It grows with inflation and is paid from the claim month (`social-security-income.ts`).
- Each dollar of an account is open or locked in a year (`computeWithdrawalEligibility`). `routeForMode` draws open money first, in the household's own order, then money locked at 10%, then an HSA's at 20%. The penalty shows on the year. "Unmet" means nothing is left to draw, a yearly cap and Portfolio money aside.
  - Brokerage and cash: always open.
  - Traditional IRA: locked until 59½. The Rule of 55 never opens an IRA.
  - Roth IRA: the owner's own contributions are always open. Converted money and growth are locked until 59½.
  - 401(k) and 403(b), either tax type: locked until 59½, or open when the owner left that plan's job in or after the year they turned 55 (the Rule of 55). Before then, the share of a Roth plan's draw that is the owner's own contributions bears no penalty.
  - HSA: locked through the year the owner turns 65, when a draw is taxed as income plus 20%. After it, a draw is assumed to pay medical costs and is untaxed.
  - 59½ counts as met from the year the owner turns 60. A Roth's growth is tax-free by the same test.
  - Roth ladders, 72(t) payments and the five-year clocks are not covered (`plan-exclusions.ts`).

### This year's income and tax

- Paycheck and tax read one model of the year's income: `computeAnnualEarnings`. It gives salary with the resolved bonus and other cash pay, the pre-tax money, and the FICA wages. Net Worth and the year close read `yearGrossIncome`: the typed income for the year, else every job's pay in it, on the same paychecks as `computeAnnualEarnings`.
- A job counts in a year when it is held on any day of it (`heldInYear` for the limits, `workedInYear` for a year close). It counts only the paychecks it pays inside the year.
- Wage AGI is wages less pre-tax payroll money, HSA money paid outside payroll and the Traditional IRA deduction. It is wages only, by choice.
- The effective rate is federal income tax over wage AGI. Social Security and Medicare are their own line.
- A household is one or two adults on one return. With a third adult who has pay, or two adults with pay on a one-person status, `returnCoverage` (`src/lib/pure/tax/return-coverage.ts`) says "not covered". Taxes, the Dashboard and the chat then give the reason in place of the year's tax. The Projection keeps its figures and lists the reason with its notes. It lists one too for two retired partners on a one-person status, who have no pay to tax this year. A third adult without pay, such as a parent, leaves the tax as it is, with one line beside it that their own return isn't included. On a joint return the couple is the primary person and whoever is nearest their age (`spousePair`).
- This year's filing status is the household setting, else the active Retirement Profile's. A W-4 never stands in (`src/server/services/tax/filing-status.ts`). With none set, Ledgr asks and guesses nothing: `returnCoverage` gives the reason in place of the year's tax, and the Projection doesn't run (`no_filing_status`, `src/lib/pure/simulation/not-configured.ts`). The Projection's working years file it too. The Retirement Profile's own status, when it has one, starts in the retirement year. `contextByYear` picks each year's, once.
- Roth IRA income is wage AGI, with the Traditional IRA deduction added back, plus taxable dividends and interest read from the bank feeds (`buildRothIraView`). The "contribute directly or backdoor" verdict keeps a margin, the setting `roth_ira_direct_margin`.

### One source for each shared figure

- Salary plus bonus: `resolveCompensation` gives the salary, the formula bonus and any amount set for the year. This year's figures use the set amount when there is one (`thisYearJobPay`). The Projection always uses the formula bonus (`projectedJobPay`).
- Employer match: `computeGroupedEmployerMatch` (`employer-match.ts`). It joins the Roth and Traditional rows of one account, then applies the match cap once.
- Contributions by account type: `aggregateContributionsByCategory`. The Retirement page's contribution list: `buildContributionDisplaySpecs`.
- Today's balances: the latest snapshot. A figure for a past year reads the year-end history instead.
- The mortgage balance: `computeMortgageBalance`. A balance from a feed or the budget app wins over the schedule.
- Other debts: `getEffectiveOtherLiabilities`. It adds the typed figure, open debts and mapped credit cards.
- Holding history: periods seen in the feed are derived on read (`deriveObservedPeriods`). Only typed periods are stored. An account whose feeds link per part keeps one history per part.

### Year-end history and returns

- Every year-level figure reads `buildYearEndHistory`. A closed year comes from its stored row, and the current year is built live. **Changes.**
- Three readers are exceptions. The Net Worth comparison reads the snapshot nearest each date. Performance edits the tables the history reads. Historical and Compare Years add the year just ended before it is closed (`withYearJustEnded`).
- A year's return divides the gain by the starting balance plus half the net flows. Total contributions already include employer money.
- An account's return is always computed. A closed category row shows its stored return, and a blank one is computed (`storedOrComputedReturn`). **Changes.**
- A year whose capital is zero or less shows its return with a note, or a dash. Linked returns leave such years out (`linkableReturn`).
- An edit to a closed year keeps the stored return's basis (`rebaseLockedReturn`). **Changes.**
- A close stops only when the year is already closed, has no account data, or a figure isn't a number. A category total is the sum of its accounts, and an unknown income is stored as blank.

### What is stored though it could be computed

Figures are worked out when read, with these exceptions:

- **`projection_cache`.** A cache of Projection, Simulation and Coast FIRE results. Its key holds every input, and it expires.
- **`net_worth_annual`.** A closed year's facts that cannot be rebuilt: cash, the home's value, other assets and debts, income, taxes and the FI target. It also holds copies of totals. **Changes.**
- **`year_close_records`.** What the plan and pay said on the day of a close. It is never rebuilt.
- **Returns and lifetime totals on `annual_performance`.** Stored at a close and carried forward. **Changes.**
- **An earlier version's extra-paycheck take-home.** Nothing reads it: a Salary Profile entry's saved net pay and schedule, `budget_income_adjustments`, and the unsettled `rule` rows of `savings_planned_transactions`. The bridge release drops it. **Changes.**
- **A utility's monthly cost filled from the budget app** (`utility_reading`). The budget app's transactions do not reach back far enough to rebuild it.
- **An account's label.** The server builds it from the owner, type and institution, and stores it.

Two more facts. An account type is stored as text and checked against the config, so a new type needs no migration. The Simulation's shipped mixes and asset classes are seeded only into empty tables.

### The engine's own rules

- `projection.ts` holds no money logic. It sets up, loops and calls the handlers.
- The order of a year is fixed in the two year handlers. ARCHITECTURE.md lists it.
- `override-resolution.ts` turns contribution and withdrawal changes into a year's settings. Salary, Contribution Profile and Retirement budget changes are read in `projection-year-handlers/context.ts`, and lump sums in `lump-sum-targets.ts`. Every other module reads the resolved settings.
- Balances change only through `balance-utils.ts`, `balance-deduction.ts` and `individual-accounts/`.
- Code outside the engine reaches it only through `engine/index.ts`, and its types through `engine/types/index.ts`. `pnpm check:layers` holds that. Two old exceptions are listed.
- A spending strategy is one module and one entry in `STRATEGY_DISPATCH`. A strategy that reads a balance reads the retirement balance at the last year-end.
- A Roth conversion fills the room under a bracket ceiling in whole dollars, and its tax is paid from Retirement brokerage money only, from each part by its balance, whoever converts. A year whose brokerage can't pay it converts less, and a note on the year says so. It raises the Medicare surcharge once, two years later. One control holds the switch, the conversion rate (unset, it follows the Bracket Ceiling) and the limit that stops a conversion below the next surcharge cliff.

### Small figure rules

Each of these settles one figure that could reasonably have gone another way.

- A percent-of-pay contribution with no job of its own counts its person's pay when Ledgr weighs one contribution against another. The HSA limit used counts the employer's HSA money (`limitUsed`).
- A job's extra paychecks fall only inside its own days, first to last (`findExtraPaycheckMonths`).
- A budget line linked to a loan holds the loan's principal and interest flat in dollars, and drops it the year after payoff. The rest of the line, such as taxes and insurance, grows with the budget and stays. A budget typed as an amount has no lines, so all of it grows (`expense-endings.ts`).
- Guardrails' capital-preservation cut stops in the Projection's final 15 years. It counts back from the Projection's last year, not from anyone's age (`guyton-klinger.ts`).
- With no contributions entered, a household saves nothing. A profile with contributions and no pay known reads a 25% rate (`profileSwitchFrom`), so a change to 0% can still pause it. That rate sizes no saving.
- When the first year's money or an employer match has no contribution to follow, it goes to Retirement accounts of that kind, by balance. With $0 in them, it follows each person's other part of the same account, then goes in equal shares (`partShares`).
- A contribution that runs into a retirement year stops at its limit, as in a working year. It is reported and never added to a balance (`decumulation-spec-contributions.ts`).
- Spending stability compares what a year delivered with its Retirement budget, never with the balance left (`stability-reading.ts`).
- A goal's sale is taxed on the year's own return, standard deduction included (`yearGainsTax`).

### Profiles and Plans: the rules

- Each profile is its own world. No profile is a default or a baseline, and an edit saves to the profile it belongs to.
- A Plan holds four profile ids and no values. Which Plan is in use is worked out, not stored (`planMatchesActive`).
- Only an admin applies a Plan.
- A profile that a Plan uses cannot be deleted (`assertNoPlanUses`). Nor can one that a Changes by year row switches to (`assertNoYearUses`).
- A page shows its own selection, else the active profile (`useEffectiveProfileId`, and `resolveProfileSelection` on the server). Budget columns have no profiles of their own.
- A stored active Salary or Contribution id that names no row reads as "none chosen", with a note. A stored Retirement id that names no row falls back to the oldest Retirement profile. Reading rewrites nothing. **Changes.**
- A Salary Profile entry has every field or does not exist; the schema is strict. Pay and the W-4 choices are one fact.
- A Contribution Profile never changes a job. Whether a contribution is also taken from bonus checks is set per account (`takesFromBonusCheck`).
- A match is figured on base salary. The bonus counts only when that account's match group is taken from bonus checks.
- The levers depend on each other one way: Contributions, then Budget, then Savings. An earlier one changes the later ones' numbers, never the reverse.
- Changes by year stay in force until the next change, except a lump sum, which happens once. Two of their three tables are household-wide. **Changes.**

### Where a setting lives and how pages link

A setting is edited on the page that reads it. The Settings page holds only what no single page owns: people, the tax tables, the glide paths, and integrations. A link into a page carries a topic, never a route (`src/lib/config/focus-topics.ts`). The topic's home page opens the right tab and scrolls to the data. `tests/lint/focus-links.test.ts` holds this.

### ESPP accounting

These nine choices say how a stock plan's statement becomes Performance figures. Most are choices about what to type. The code holds the sixth and the ninth.

1. A purchase belongs to the year its payroll was withheld, not the year it settled.
2. Contributions are the market value at purchase, not the price paid.
3. Employer money is that market value less the price paid: the discount.
4. A transfer out of the plan is a negative rollover on the plan's account.
5. The same amount is a positive rollover on the receiving account, whose contributions stay $0.
6. Gain is ending less beginning, less contributions, plus withdrawals, less rollovers, plus fees (`computeGainLoss`).
7. A dividend that stays in the account is not a withdrawal.
8. Commissions and foreign tax withheld on dividends are fees.
9. The stored cost basis is the price paid. The Projection's tax basis is the market value at purchase, because the discount is taxed as pay.

### The Simulation's method and sources

- Each asset class has a return above inflation and a swing (`src/lib/config/class-history.ts`). Ledgr worked both out from public market history; `scripts/gen-class-history.py` is the method.
- The stored return is the rate a class compounds at. Draws are log-normal, with the yearly average that compounds at that rate (`random.ts`).
- Correlations come from the same history, on 12-month returns, with shorter histories joined to longer ones (`class-correlations.ts`). They apply through one Cholesky factor per run.
- The year's mix is the glide path at the primary person's age. The built-in mixes are published ones and follow the plan's retirement age (`reference-data/simulation-presets.json`, `published-mix.ts`).
- Every account earns the year's one blended return. A year's return is the draw above inflation, times that trial's inflation.
- Trial `i` draws from the run's seed plus `i`. Every run takes the same seed, whatever the plan.
- With inflation risk on, each year draws one independent shock. **Changes.**
- A band is a percentile of one year's retirement balance across all trials. Failed trials stay in at the balance they have left, which is $0 once the money has run out. Today's dollars use each trial's own prices.
- The Fixed-return plan grows at the profile's growth choice (`growth-model.ts`, `growthLine`). A mix grows at the rate its classes compound at together, at each age, with the plan's inflation on top (`mix-rates.ts`). So higher inflation moves the plan and the Simulation the same way.
- The "Money Guy" choice grows at the rate Money Guy publishes for the primary person's age today, compounded monthly. From the year they turn 65 it grows at 5.5%, retired or not. Money Guy publishes no rate for each year past 65, so that change is Ledgr's own step. The rule is in `reference-data/return-rates.json`; `growth-rule.ts` (`growthRuleLine`) turns it into the plan's rates. Its Simulation takes its swings from Balanced's mix, scaled to the rate at each age (`glide-path-picks.ts`, `return-centre.ts`).
- The "Your rates by age" choice grows each year at the rate typed for the primary person's age (`return_rate_table`, one set for the household). A rate applies until the next age typed, and the last one to every age after. With no rate for today's age the plan asks for one. Its swings come from Balanced's mix too, scaled to the rate at each age.

### Milestones

- One function judges every financial rule: `evaluateMilestones` (`src/lib/pure/advice/milestones/`). Its input is built once (`buildMilestoneInput`), and the thresholds are config. No page judges a rule itself.
- A reached year comes from the year-end history, this year included. The day Ledgr first saw it is stored. An expected date comes from the Projection, with today's cash held flat.
- FI milestones count every account plus cash, Portfolio money included.
- Where two published sources differ, a household setting picks one for every surface: the checkpoints by age, and the savings-rate target.
- The savings-rate milestone counts the employer match below a high-income line and leaves it out above. It is judged to whole percents, so 14.5% meets 15% (`meetsRateTarget`).
- The savings target uses the household's average age, on the Dashboard and on Milestones. That average is over the people the plan is for (`planPeople`), so a listed child, or a parent with no job, isn't in it. Every year on record averages the same people. With no filing status, the high-income line counts the same people.
- The Wealth Score is Money Guy's accumulator score, on the household's average age and its income averaged over the last three years. Net Worth, the Dashboard and Milestones read one figure. It doesn't show without income.
- Net Worth shows a second figure, Net worth vs. income earned: net worth as a share of all the income on record. It depends on how many years are entered, so it says how many, and no milestone reads it.

### Relocation's purchases

- A purchase has one shape and one calculation path (`RelocationLargePurchase`, `src/lib/pure/retirement/relocation.ts`).
- In its year, retirement money pays the cash part of the price and receives any sale proceeds. The draw pays its own tax.
- Loan payments join the relocation's spending from the purchase year, for the loan's term.
- Three shapes aren't covered: a purchase dated before the planned move, a move after retirement while someone still works, and a purchase loan with no term. The save refuses each. A household already retired can plan a move for any year. A scenario already saved in one opens with one message that names the field to fix, and shows no result until it is fixed (`relocationRefusal`).
- Ongoing costs join from the purchase year on. They are typed in today's dollars and grow with inflation.
- The FI target rises by the ongoing costs. Loan payments stay out, because they end: they count in whether the money lasts.
- The page shows three effects: on the FI target, on the FI year beside the year the plan retires, and on whether the money lasts. Every figure is in today's dollars, except a purchase's typed price and sale proceeds, which are in its year's.
- A move is safe when its plan holds and it adds no early-withdrawal penalty. If a purchase or the living costs after the move draw locked retirement money, with more penalty in a year than staying pays, the move is unsafe, and the page says so (`moveProblem`). A penalty the household pays without moving doesn't count.
- The page shows the planned move year, else the earliest safe one (`shownMove`).

### The financial philosophy and its stated deviations

These are choices with no calculation behind them. DECISIONS.md holds them; this is the short form.

- From YNAB: every dollar has a job, and large rare costs become monthly saving. Ledgr is the planning layer above the budget app.
- From the Money Guy Show: the order of operations, checkpoints by age, a 25% savings rate, and money spread across tax types. Where Ledgr shows a Money Guy figure, it means to match Money Guy's. **Changes.**
- From the Bogleheads: balances by account, not by fund; the whole history kept; low costs.

Three places where the code departs from its own rules, on purpose:

- Choosing a profile needs the database, so it lives in `src/server/services/`, not in the engine.
- The schemas for a profile's stored fields are written by hand, not derived from the account-type config.
- Plans keep the name `scenarios` in the table and the router.

## Not true yet

These changes are decided and not built. Until each lands, the sections above are the truth. Delete an entry here when its change lands, and fix the section it names.

**The joins between steps**

- The pay-stub check compares a stub with Ledgr's paycheck and suggests no cause.

**What Ledgr covers**

- A home gets its own record, so a home with no mortgage counts.
- Ledgr says where it stops, on the page where the number is. That covers state income tax, the Roth-only catch-up for high earners, and the total limit on an after-tax 401(k).
- Paycheck and Contributions say, beside the match, that contributions are spread over the year and a true-up is not checked.
- Later, and small: a partner's death, as one switch. The survivor files single, keeps the larger benefit, and spends a percentage of the budget or a Budget profile.

**What a household that touches nothing gets**

- Setup asks for Social Security. Until it is answered, the retirement answer is marked "Social Security not entered".
- A new brokerage account asks for its category when it is created.

**A tax year is whole, or it is not used**

- One check runs when a tax year is saved. The several ways of handling a missing figure go.

**Levers**

- The Simulation's headline and the strategy comparison share one run.
- Changes by year belong to the profile.
- A Milestones card shows Money Guy's five levels of wealth. The tests Money Guy does not publish are named on the card as Ledgr's own.
- The Projection's notes say what the plan did. Notes about unreadable stored values go at the stop.

**The engine's shape**

- One input per person: a household is a list of people.
- One path for a year's contributions.
- Whole years with one part year, counted in months.
- Named inputs for the working year's stages.
- `buildEnginePayload` returns two things: the engine's input and the page's extras.

**Performance totals are worked out, not stored**

- One function gives category, Portfolio, Retirement and lifetime totals, and their returns, for open and closed years. Snapshots, each account's year figures and the close facts stay stored.
- One flag says a year is closed. An edit to a closed year changes one fact.
- Where a stored total differs from its accounts today, the bridge keeps the difference as a history row. No recorded figure moves.
- A closed year's split by tax type is read from that year's snapshot.

**Outside the calculations**

- Budget columns and the active profile get real ids. Budget-app links that never sent anything are removed. The bridge asks once about investment links that pull.
- A pull gives each owner's part of an account its own linked balance.
- Turning a budget item into a savings goal keeps its amount: each Budget profile's goal gets that profile's own amount.
- A bank account that returns to the feed is never paired without asking.

**Old data: one bridge, one stop**

- The last v0.12 release is the bridge. It converts all stored data and adds no features.
- v0.13.0 opens only data and backups from the bridge or newer. It refuses anything older before changing it, with one message that names the release to start first.
- After the stop, the converters, the walk through old backups and the lenient readers are deleted. Bad stored data stops with a clear message.
