# Ledgr: Decisions

Settled product and architecture choices. A changed decision replaces its entry; git keeps the old text. Dates are month-day, 2026. The app follows everything above "Decided, not built yet", except where an entry says "not yet everywhere".

## What Ledgr covers

- **Common situations, done accurately.** For the rest, Ledgr says "not covered" (not yet everywhere). (12-27)
- **A fix must matter to a common household.** Prefer the change that removes a path. (12-21, 12-27)
- **Not covered:** state income tax, itemized deductions, married filing separately, pre-2020 W-4s, 457(b), SIMPLE and SEP accounts, brokerage dividends in the plan, asset location, fund overlap. (11-02 to 12-19)
- **No calculation is tuned to one household.** (10-19)

## Words and screens

- **One term per meaning.** A Plan is a saved set of four profiles. The Projection is the retirement forecast. The Simulation is never "Monte Carlo". (11-02)
- **Each profile is its own world.** None is a default. Its changes by year are not its own yet. (10-19)
- **Plan dates show the year,** with ages on hover. (10-31)
- **One reading per headline,** for pages, the report and the chat. (12-12)
- **Design changes how something is shown.** Removing content needs a decision. (11-02)
- **Milestones celebrates, Recommendations advises, Benchmarks compares.** (10-31)
- **No change log, developer words or doubts the reader can't act on.** (12-16 to 12-27)

## The Projection and the Simulation

- **The Retirement budget is the need. The strategy is the policy.** Ledgr shows the gap. (11-02)
- **Every cost is in the budget unless Ledgr names it separately.** The Medicare surcharge (IRMAA) is on top by default. (11-02, 11-15)
- **One bar judges a plan:** 90% of Simulation runs fund every year. "Watch" is a note. "On track" waits for a finished run. (11-03, 12-12)
- **A page's Simulation takes at most 30 seconds.** (12-08)
- **The Simulation runs 1,000 trials unless the user picks another count,** all on one seed. It has no return limits. The inflation spread stays. (12-29)
- **Setup asks what the first answer needs, then shows it:** the household, its pay, its savings accounts, the Retirement budget and Social Security. A typed $0 stays $0. (12-27, 12-29)
- **Money never crosses between Retirement and Portfolio accounts.** (11-29)
- **A goal's draw covers its own tax.** A planned withdrawal draws only its amount. (11-27)
- **Withdrawal orders and Roth conversions rank by after-tax value.** (12-24)
- **Returns come from public market history,** or Vanguard's forecast by choice. Ledgr works out correlations from the same history. Restricted publisher figures stay out. (12-19, 12-21)
- **All nine spending strategies and Simple tax mode stay.** The strategies cite Morningstar. (12-27)
- **Each profile has one growth choice,** for the plan and the Simulation. New profiles start on Balanced. The upgrade asks which choice each existing profile gets. (12-27)
- **Growth rates typed by age are one of those choices.** They are one set for the household. (12-27)
- **Only a brokerage account can be Portfolio money.** (12-27)
- **The Medicare surcharge reads retired years only,** and the same Medicare month as the HSA limit. A conversion's Medicare surcharge is charged once. A note says when no brokerage can pay its tax. (12-27)
- **The Salary Cap is in today's dollars.** (12-27)
- **In a retirement year, a lump sum for a Retirement brokerage covers that year's need first.** Under a strategy that sets the withdrawal from the balance, it goes in whole, unless "Social Security comes out of this amount" is on. (12-27)
- **Raises follow inflation.** (12-27)
- **Locked money is drawn last,** with the 10% penalty shown on the year. No account has its own switch for it. "Unmet" means nothing is left. (12-27)
- **Household brokerage money is taken by balance.** A conversion is a whole-dollar amount, or the whole Traditional balance when all of it fits. The sale that pays its tax is worked out directly, not searched for. (12-27)
- **A working year's take-home takes off the year's tax,** not the withholding. (12-30)
- **Working years file under this year's status.** The Retirement Profile's applies from the retirement year. (12-30)
- **A year's contributions have one path.** The working-year routing lever goes. (12-27)
- **Remove Required Withdrawal Smoothing and six small levers.** (12-27)
- **Everyone sees the tax behind a year. The Retirement page leads with the answer.** (12-27)

## Limits

- **Auto Maximize aims for the person's whole yearly limit,** shared across jobs. (12-21)
- **Future limits grow with the plan's inflation** unless the user sets a rate. (12-24)

## Performance and the home

- **Snapshots, Performance entries and closed years are the record.** Bank feeds only suggest. (12-04)
- **A new snapshot never recomputes a gain.** A row that doesn't balance gets a quiet line. (12-19, 12-26)
- **A back-dated snapshot neither pulls nor pushes balances.** (12-27)
- **Closing a year stops only** if it is already closed, has no account data, or a figure isn't a number. (12-19)
- **An account's owner comes from its parts.** (12-05)
- **Past net worth reads linked balances on that day,** all or none. (12-27)
- **Property tax is one entry a year.** (12-19)
- **No extra precision for estimates that closing the year replaces.** (12-25)

## Data and tax figures

- **Missing shows as missing, never $0** (not yet everywhere). One person's Social Security never fills another's. (11-03, 12-11)
- **An upgrade runs by itself, and a failed one changes nothing.** It refuses a row it can't read. (11-27, 12-27)
- **Tax figures ship as cited data,** one file a year, outside releases. A second hand-keyed set checks them. (10-26 to 11-03)

## Databases and budget apps

- **SQLite is the default. PostgreSQL is equally supported.** (11-01, 12-27)
- **YNAB and Actual are equals.** Every budget feature is built and tested for both. (11-01, 12-27)
- **A push sends only clearly linked parts.** (12-26)

## Sign-in and roles

- **Two roles: an admin edits, a viewer looks.** Only an admin applies a Plan. (12-27)
- **Controls show only to people who can save them.** (12-25)
- **A viewer's visit still records a milestone reached.** (12-27)
- **The one-time setup code guards the first admin,** in place of a gate that remembers it closed. A throttled local admin stays for emergencies. (12-11, 12-27)
- **The demo runs only as its own server.** (12-27)
- **Only an admin exports or restores a backup.** A restore never changes who can sign in. (12-27)
- **Development sign-in never reaches production.** Sessions last 4 hours. (11-01, 11-10)
- **Outside addresses are checked.** Only the admin's Actual server and the operator's sign-in server can be private. Tax data comes only from GitHub. (11-05 to 11-11)

## The chat

- **It is read-only, runs as the signed-in person, and stores no conversation.** It is off in the demo. (12-06, 12-24)
- **It looks things up freely.** For what Ledgr works out, it uses the pages' own answers. For the rest, it queries copies of the household's data and does its own arithmetic. Nothing double-checks its figures. It replaces the checked lookups, which left most plain questions unanswered. (12-29)
- **Single transactions can go to Anthropic,** store names included. Memos and typed notes never do. (12-29)
- **An admin sets the daily cap and allowed models.** A declined question never goes to another model. The service address is fixed. (12-10, 12-12)

## Money Guy

- **AAW and PAW keep their names.** (12-21)
- **The Wealth Score is Money Guy's accumulator score,** with their bands and a three-year average income. No score shows without income. (12-27)
- **Net Worth keeps the share of income earned beside it,** under its own name and with the years on record. (12-29)
- **Money Guy's and Fidelity's checkpoint tables both stay.** (11-02)
- **Growth follows Know Your Number:** the primary person's age today sets the rate, until the year they turn 65. From then on it is 5.5%, whenever the plan retires. Money Guy publishes no rate for each year past 65, so that change is Ledgr's own step, and the page says so. Balanced supplies the swings. (12-27)

## Code and releases

- **Config declares, code executes.** Code asks what an account type does, never which it is. (11-04)
- **Calculations live in `lib/pure/`, without a database.** The UI never imports server code. Only reads with two readers, or that parse stored JSON, are shared. (11-08)
- **Outside responses are parsed before anything is written.** (11-02)
- **Names are full words.** (11-08)
- **A restructuring moves no figure.** A figure change states its cause in dollars. (11-08)
- **Green CI on `main` is enough to release.** Failed jobs alert any webhook. (11-08, 11-10)

## Decided, not built yet

All 12-27 unless dated.

**Coverage**

- HSA withdrawals in retirement count as medical and untaxed.
- Cover one or two adults on one return.
- Before 59½, use brokerage and cash first. Locked money pays the 10% penalty.
- Later, one switch covers a partner's death: the survivor files single, keeps the larger benefit, and spends a percentage of the budget or a Budget Profile.
- Say "not covered" where it matters: state tax, Roth-only catch-up, Roth ladders, 72(t), five-year clocks, self-employment, qualifying surviving spouse.
- Relocation shows the earliest safe move year and three effects: FI target, retirement year, whether money lasts. It refuses three rare purchase shapes when they are saved; one already saved opens with a message and no result.

**Defaults**

- Ledgr asks for a new brokerage account's category and a missing filing status.
- No budget means no verdict.

**Projection and Simulation**

- A mix's return source, history or Vanguard's forecast, stays as it is today.
- Every year draws the spending that pay doesn't cover, and shows what it can't draw.
- A job pays in the months between its own dates, read against today. A part year counts in months. (12-21)
- The plan's notes say what the plan did.
- Income tax comes from the rate table. A linked mortgage payment stays flat.
- Social Security is one amount, at full retirement age.
- "Changes by year" belongs to the profile.

**Limits and pay**

- One "money in so far" figure per account: the record, or the plan marked "estimated". Closing an account stores no close date, as today. The day its figures are known through does that job.
- One rule for room in a limited account. The match follows the contribution that earns it. Money over a limit stops at the limit. An IRA's pay limit reads all of a person's pay for the year.
- Paycheck and Contributions say, beside the match, that contributions are spread over the year and a true-up isn't checked.
- A tax year is whole, or it is refused when saved.
- "Scales with salary" is a choice for brokerage only.
- Take-home from an extra paycheck is worked out when read.
- The pay-stub check compares a stub with Ledgr's paycheck and guesses no cause.
- A 27th payday is an ordinary paycheck. "A known payday" sets twice-a-month pay.
- A year with 27 or 53 paychecks says so, and the person can say that its January 1 check was paid the December before.
- After-tax 401(k) money stays a typed amount, and its 415(c) check goes.
- An optional Medicare month ends HSA room. Blank means the 65th birthday's month.

**Performance and the home**

- A home has its own record. Mortgage payoff uses the live balance.
- Performance totals are worked out on read. The conversion can't move a recorded figure.
- Portfolio Quick Look shows the gain without deposits.
- A bank account that returns to the feed is never paired without asking.

**Data and access**

- **The bridge is the last v0.12 release, with conversions only.** v0.13.0 refuses anything older, before changing it.
- No migration ships between them. What the bridge read stays one more release.
- After the bridge, bad stored data stops with a clear error.
- Budget links that never sent anything go. A push never becomes a pull. A save names what wasn't sent. The bridge asks once about investment links that pull.
- A pull gives each owner's part of an account its own linked balance.
- Turning a budget item into a goal keeps its amount: each Budget profile's goal gets that profile's own amount.

**The chat**

- "What if I save more?" puts the money in the account named, or in brokerage.

**Money Guy**

- Where Ledgr mirrors Money Guy, it matches what they publish.
- The savings target and a couple's accumulator score use the household's average age.
- A card shows Money Guy's five levels of wealth above the Order of Operations. Money Guy's names are credited. The tests Money Guy doesn't publish are stated on the card as Ledgr's own.

**How the work is done**

- A found case must be something a common household meets, or it ends as "not covered". No release has a target number of small fixes.
- Size limits and the writing check warn. A commit says what figure moves, what API changes and what the user sees.
- Tests record headline figures, not whole responses.
- One page-size limit. SQL counts may reach twice today's. Engine speed is checked before a release.
