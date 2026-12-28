# Ledgr: what it is and how we build it

Read all of this before you change anything. It takes about ten minutes. [DESIGN.md](DESIGN.md) explains how the app
works, [DECISIONS.md](DECISIONS.md) lists the choices already made, and [CONTRIBUTING.md](../CONTRIBUTING.md) has the
conventions and commands.

## What Ledgr is

Ledgr is a household's financial command center. At its core is a calculator that runs from a paycheck to the end
of retirement, with a simulation beside it. It follows federal tax law. It brings the budget, accounts, investments,
net worth, the mortgage and home upkeep into one place.

It answers the questions an ordinary household asks:

- **Now:** What is my take-home pay? What tax do I pay? Is this month's budget funded?
- **This year:** How much can I still put in my accounts? Am I getting the full match? Am I saving enough?
- **Over time:** What is my net worth? How are my investments doing? When can I retire? Will my money last? What
  will tax, required withdrawals and Medicare take? When do we claim Social Security? Roth or Traditional?

A person, without an AI, must be able to maintain it.

## What Ledgr covers

**Ledgr covers what is common:** what applies to most American households, or what ordinary people commonly plan
for. It does not cover everyone. "Ledgr doesn't cover this" is a good answer.

**Covered:**

- One or two adults on one federal return: single, married filing jointly, head of household.
- W-2 pay, federal income tax and payroll tax, the child tax credit, withholding from a W-4.
- 401(k), 403(b), IRA, Roth, HSA and brokerage accounts. Employer match. Yearly limits and catch-ups. A Traditional
  IRA deduction. Changing jobs.
- Social Security with spousal benefits. Medicare and its income surcharge. Required withdrawals. Roth conversions.
- Retiring before 59½ on brokerage and cash, with each part of an account open or locked.
- A budget and savings goals, a home, a mortgage, utilities, net worth, Performance and Portfolio history.
- Relocation: the earliest safe year to move, and what the move does to the FI target, the retirement year and
  whether the money lasts.
- Stock plans as accounts held and shown. A printed report. A chat that reads Ledgr's numbers.
- A partner's death, as one small switch. It is decided and comes later.

**Not covered.** Each of these is one line on the page where the number is, and no code:

- State and local income tax. Itemized deductions. Married filing separately. Self-employment.
- Three or more adults. Two unmarried earners on separate returns.
- 457(b), SIMPLE and SEP accounts. The total limit on employer and employee money. The Roth-only catch-up for high
  earners.
- Roth conversion ladders, 72(t) payments and the five-year clocks. Marketplace premium subsidies. Charitable gifts
  from an IRA. The Social Security earnings test.

The list of what the plan leaves out is `src/lib/config/plan-exclusions.ts`. Adding a "not covered" line there is a
complete answer to a rare case.

## Should we build or fix this?

Ask these in order, before any code. Write the answers in the commit or the plan.

1. **Is it common?** Would one of the common households meet it in ordinary use? Name the household. "It can
   happen" is not an answer. "The law says so" is not an answer.
2. **How much is it worth?** Give the dollars on that household. If nobody would decide differently, stop.
3. **What happens if we do nothing?** A number slightly off is acceptable. A badly wrong answer with no warning is
   not: say "not covered", or refuse the input when it is saved.
4. **Can one general rule replace it?** If the fix is a new branch, flag, setting, note or saved state, look for the
   missing idea. A second fix in the same place means the model is wrong.
5. **Does the code get cleaner?** A change must leave fewer ways to reach a number, or the same. Never save lines by
   copying logic, cramming code together, or dropping an explanation someone needs.

If 1 or 2 fails, the answer is a "not covered" line or nothing. A found case that fails them is not put on a list.

## How Ledgr calculates

**Data comes in, one clear calculation runs, the numbers are shown.** Rich data is welcome. Complicated steps are
what we remove.

1. **One calculation per figure.** Any number on screen has exactly one code path that produces it. Two paths will
   drift, even if they agree today. Headlines and verdicts are built once on the server; pages, the report and the
   chat only word them.
2. **Accurate, then simple.** First ask whether it is common. If it is, get it right against the law. Then make it
   as simple as it can be without losing accuracy. Precision nobody would act on is not accuracy.
3. **Don't be clever.** Ledgr doesn't guess, and it doesn't decide by a rule nobody can look up. Recommendations
   and milestones follow stated rules with a named source. Where Ledgr mirrors a published rule, it matches the
   publication: Money Guy's growth rate and accumulator score, Morningstar's spending strategies, the IRS tables.
4. **Full control of common things.** Every lever that does something is kept and shown, with the numbers behind
   each result. A lever that repeats another, does nothing, or improves the answer by leaving a cost out is removed.
5. **Sensible with no settings touched.** Defaults are stated, stored and visible. Where no sensible default
   exists, Ledgr asks, and marks the answer until it is told.
6. **Missing is missing, never $0.** Missing money shows as missing. $0 means the data says none.
7. **Bad data stops with a clear message.** Input is checked when it is saved. Stored data is checked once when it
   is read. A value that can really be blank is handled in one place.
8. **A tax year is whole, or it isn't used.** Yearly figures live in `tax-data/us-federal/<year>.json`, each with
   its source. Code holds no yearly figure.
9. **Store what was typed or synced.** Totals are worked out when read. A closed year keeps only the facts that
   can't be worked out again: cash, home, debts, income and the close record.
10. **What-ifs are opt-in.** A what-if is labelled, never writes the active profiles, and never leaks into other
    pages.
11. **Every profile is its own world.** A profile's settings and its changes by year belong to that profile. Money
    never crosses an account's category. An account held in parts is handled part by part, each with its owner.
12. **One growth choice per profile.** The Fixed-return plan and the Simulation both obey it. The Simulation is the
    plan with market swings. One bar judges the Simulation: 0.90, on Portfolio Survival.
13. **A date for the whole plan shows the year. An age names whose it is.** Retirement logic never averages ages.
    A figure defined on age, such as the income multiples and the accumulator score, uses the household's average
    age. The Money Guy rate uses the primary person's age.

## Code standards

Clean, documented, shared code is the point of the project. These standards are not optional.

1. **Shared logic.** One function per calculation or rule, used by every caller. A second copy is a defect. Search
   before you write.
2. **One home per idea.** A concept lives in one obvious file, and that file does one thing.
3. **Calculations are pure.** Business logic lives in `src/lib/pure/`, with no database or network imports. Routers
   fetch, call pure functions and save. A page holds no calculation.
4. **Behaviour that is really data lives in config.** Account types, tax figures, labels and orderings are config
   entries that code reads. Code asks what an account type does, never which one it is. A look-alike account type
   is one config entry. New tax behaviour is engine work: add it as a named property, and say what the property
   is for.
5. **Types carry the state.** A closed set is an enum or a config-derived union, never `string`. Fields that travel
   together are one object. A field has one meaning. Identity is an id, never a label or a position.
6. **Data crosses layers as data.** Nothing branches on text meant for people. The engine emits facts; the page
   words them.
7. **Comments say why.** They state what is true now and why the code is this way. Law citations stay. History
   goes in the commit. Never delete an explanation to make a file shorter.
8. **Names are full words,** and one word has one meaning. [GLOSSARY.md](GLOSSARY.md) is the dictionary.
9. **"Now" is resolved once.** A request resolves its date once and passes it down. No calculation reads the clock.
   The exceptions are a step that means "now" after a network fetch, the stamp of when a row was written, and
   housekeeping: rate limits, cooldowns and cache ages.
10. **Change the model, not the branch.** A rename or removal sweeps every caller, alias and comment. A new shared
    function ships with a real caller.
11. **Delete rather than keep.** When a new way lands, the old way goes in the same change. Two ways never run side
    by side.

## Data and installs

1. **Two databases, both supported.** SQLite is the default install; PostgreSQL is equal. Raw SQL goes through
   `lib/db/compat.ts`. A database sum of money goes through `moneySum`. Every mutation runs on a real database in a
   test.
2. **Two budget apps, both supported.** YNAB and Actual Budget are equals: every budget feature, fix and test
   covers both.
3. **Money is whole cents,** in a column or in JSON.
4. **A transaction waits only on the database.** No network call or file read inside one. A read-merge-write of
   stored JSON is one step.
5. **Outside responses are parsed, never cast.** A bad shape fails before anything is written.
6. **A failed upgrade changes nothing.** A migration checks before it writes.
7. **One break for old data.** A bridge release converts everything, recorded history included. After it, Ledgr
   opens only data and backups from the bridge or newer, and refuses anything older before changing it, with one
   message that names the version to start first. No code is kept for data older than the bridge. Nothing with a
   migration ships between the bridge and the stop.

## Security

1. **Every write goes through a permission gate.** The gate on a button and the gate on its mutation are the same.
   A read-only procedure never writes household data; it may fill the result cache. There are few exceptions. Any
   signed-in visit can record a milestone the household has reached. Creating the first admin and applying a Plan do
   their own check, and starting or leaving a demo needs only a session.
2. **The pages that hold keys and connections open only for an admin.**
3. **A demo-only server blocks every write path,** including the API routes that bypass the tRPC middleware. A demo
   inside a household install never writes household data; its edits go to the demo's own schema.
4. **The first admin is created once.** The gate that allows it can't reopen while someone can sign in.
5. **Nobody can lock every admin out.** The admin sign-in group has one save, and a person can change it only to
   a group they are in.
6. **Only an admin exports or restores a backup,** and a restore never changes who can sign in.
7. **Budget-app pushes send only clear links.** A value Ledgr owns is never overwritten by a pull.
8. **The chat is read-only,** and every number it states comes from Ledgr.
9. **Nothing about a real household goes in this repository.** Tests use made-up households.

## Tests and changes

1. **A figure changes only with its source and its size.** Name the law or document, and give the change in
   dollars on a stated household. The maintainer signs the before-and-after table.
2. **Work the answer from the source first.** For a law-based calculation, the expected value comes from the law,
   worked before reading the code. A test pinned from Ledgr's own output shows only that Ledgr agrees with itself.
3. **Follow a household through.** The common households run from what is typed to the answer on screen. A step
   that is right alone and wrong in the chain is the usual kind of bug here.
4. **Tests set up only what a screen can create.**
5. **A new calculation gets its row** in [CALCULATIONS.md](CALCULATIONS.md), with its authority, in the same
   change.
6. **One review per change.** A commit message says what figure moves, what API changes and what the user sees.
7. **A count that guards a rule only falls.** The lint counts for casts, fallbacks, clock reads and unlabelled
   controls are how these rules bite. Raising one needs the maintainer. Size limits and the writing check warn.

## Writing

Plain words, short sentences, active voice. Say what the user sees. Use the product's words from the glossary:
"Projection", "Simulation", "Plan", "Retirement budget". Text the user sees changes in its own commit.

## Not true yet

These rules state where Ledgr is going. The code doesn't follow them yet. Don't build on the old behaviour, and
don't add to it. **Don't remove an old protection early either: it stays until its replacement lands.** That covers
the lenient readers and converters, the backup rules for non-admins, and the first-admin gate. Each item leaves this
list in the change that makes it true.

- **One calculation per figure** is broken in four places: "money in so far this year" has ten readings; income tax
  is reached three ways that agree; Performance totals are stored and also rebuilt; the plan and the Simulation
  grow at different rates.
- **Coverage.** The child tax credit, the Traditional IRA deduction, a home with no mortgage and twice-a-month pay
  on the 15th and last day are not built. HSA withdrawals are still taxed as non-medical. Code still exists for
  several "not covered" items. Eight of them have no "not covered" line yet, and the lines show on the Retirement
  page only.
- **Defaults.** A blank Social Security amount counts as $0; a blank raise counts as none; a new brokerage account
  defaults to Portfolio money; a plan with no budget still gets a verdict; an unset filing status is taxed as
  Single.
- **Missing is missing.** About 40 places on pages still show $0 for a missing figure.
- **Bad data stops.** Stored data is still read leniently, with notes, until the bridge release.
- **A tax year is whole.** A hand-edited year can still lack a figure.
- **Store what was typed.** Performance keeps about 36 saved copies and totals. Home value is stored on a loan.
- **Every profile is its own world.** Lump sums, routing and salary changes by year are still household-wide.
- **The Projection.** It follows one job per person, read against the latest snapshot's date. Before withdrawals
  start, a year draws for spending only in one shape. The employer match is pooled and spread by balance. One-person
  and two-person households use different input fields.
- **Levers.** The removed and combined levers listed in DECISIONS.md are still on screen.
- **Money Guy.** The growth rate still falls each year, and Net Worth still shows Ledgr's own Wealth
  Score beside Money Guy's.
- **Security.** There are nine permissions, not two roles. A non-admin can still export and restore; such a
  restore keeps today's logins, access settings, chat settings and credentials, and keeps links only where they
  name the same row. An admin's restore still replaces who can sign in. The one-time setup code isn't built, so
  the first-admin gate and its latches are what protect a new install. Applying a Plan checks the permission for
  every profile it changes; it becomes an admin's action. On Portfolio settings, only an admin changes a
  contribution's match, auto-maximize and Roth route. A demo can still open inside a household install; a signed-in route answers 409 while one is
  active, and a demo-only server on SQLite serves the one database it is given.
- **Code standards.** "One config entry" for an account type isn't true: about twenty lists are built when the app
  starts. Budget columns are known by position, and the active profile by a loose id. Some work that needs the
  database still lives in router procedures.
- **Smaller known limits.** "Money left each month" misses a contribution paid from the bank with no budget line.
  A few reads have no full order, so the two databases can list rows differently. A mortgage payment counts from
  12:00 UTC on its day. A stored figure this version can't read, or a negative balance, counts as $0 with a note.
- **Old data.** Converters and readers for every version back to the first are still in the code until the stop.
- **Tests.** Most tests record whole responses. No test follows a household from typing to the answer.
