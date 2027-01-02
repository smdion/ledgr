# Changelog

All notable changes to Ledgr will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

# v0.13

## [0.13.2] - 2027-01-01

From v0.13.1, there is nothing to do before or after you upgrade.

### Changed figures

- **On Historical, this year's End Bal is now Performance's own balance,** like every earlier year's. It was the latest snapshot's total. Take a made-up household that updates Performance to $1,700 after a $1,650 snapshot: End Bal goes from $1,650 to $1,700. Net worth doesn't change.

### Added

- **Milestones shows Money Guy's five levels of wealth:** your level, what the next one takes, and the nine steps of the Financial Order of Operations. Level 4 uses Money Guy's test. Ledgr chose the others, and the card says so.

### Changed

- **Milestones opens with what you've reached,** year by year. Then come the Financial Order of Operations, your level of wealth, what's on pace and when, and what's still open. Amounts are in whole dollars.
- **Account types read "401(k)" and "403(b)".** Account names recorded for earlier years stay as they were.
- **Assets says "Synced from Actual Budget" or "Synced from YNAB".**
- **Deleting one month's extra-paycheck change asks first.**
- **On Historical, the "?" beside this year's End Bal shows only when it is needed:** when a snapshot is newer than your last Performance update.

### Fixed

- **Milestones says when the expected dates couldn't load, and offers a retry.** It said "Not enough data".
- **Budget and What-If say this month's extra paycheck is on top of the monthly figures.** They said it was already included.
- **The Household Income card names the Salary Profile,** where its pay comes from. It named the Contribution Profile.
- **Error messages say what is wrong** in the forms that showed raw codes.
- **The last browser pop-ups are Ledgr's own messages.**
- **A category search with no match says so.** It told you to sync your budget app.
- **Screen readers get headings in the right order** on Assets, Tax Buckets and Taxes.

### If you run your own scripts

- `projection.computeTaxProjection` rows no longer have `cumulativeTax`.

---

## [0.13.1] - 2027-01-01

From v0.13.0, there is nothing to do before or after you upgrade.

### Changed figures

- **Benchmarks counts a linked account that sends only a balance,** once its funds are in Portfolio → Holding History. Take a made-up household with $6,000 in funds and a $10,000 HSA that sends no funds. Money counted goes from $6,000 to $16,000, US stocks from $4,000 to $8,800, and fund costs a year from $5 to $11.

### Added

- **Benchmarks names an account it can't count,** and links to where you enter its funds.

### Removed

- **The warning about a required withdrawal you couldn't meet.** It was always $0, so it never showed. The printed report no longer mentions it.

### Fixed

- **Every figure on the page updates after any save.** A few could stay old until you reloaded.
- **The printed report describes the withdrawal order you chose.** It described Bracket Filling for every plan.
- **Extra paychecks say when a job's pay is missing,** and where to set it.
- **With no Salary Profile active, the Projection no longer also says you save nothing.**

### If you run your own scripts

- `projection.computeTaxProjection` rows no longer have `rmdShortfall`.

---

## [0.13.0] - 2026-12-31

> Rollup of everything since v0.12.0. For patch-level detail, see the v0.12.x entries below.

**Start v0.12.8 once before you install this version.** v0.13.0 opens only databases and backups that v0.12.8 or a later v0.12 has converted. If yours hasn't been, it stops and changes nothing.

With the old data converted, the code that read it is gone. When Ledgr can't use a saved setting, it now says which one, instead of guessing. The wide tables work on a phone, and every page follows an edit at once. **For most people no figure moves.** The exceptions are under "Changed figures".

### Upgrading

**Before you upgrade:**

1. **Start v0.12.8 once, and wait until a page opens.** It converts your database and the versions saved on the Versions page. If you already run v0.12.8, this is done. If you run something older than v0.11.3, start v0.11.3 first.
2. **Look in v0.12.8's log for `saved_version_not_converted`.** Most people have none. v0.13.0 refuses each saved version it names. The original is in the backup folder, in a file whose name begins with `saved-version-`.
3. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it. Do this after v0.12.8 has run, so v0.12.8 can open it.

**After you upgrade:**

1. **Reload every open Ledgr tab.** A page left open from before can show errors until you do.
2. **If a page says "This page can't be worked out yet", follow the link it gives.** It names a saved setting Ledgr can't use. Most people never see it. Your other pages still work, and nothing was changed.

**If you skipped v0.12.8,** Ledgr doesn't start, and your data stays as it was. The log says "This database hasn't been through Ledgr v0.12.8." Start v0.12.8 on that database, wait until a page opens, then upgrade again.

**A backup made before v0.12.8 can't be imported directly.** Start v0.12.8 on an empty database and import the backup there. Then upgrade that database to v0.13.0. Keep a copy of v0.12.8 if you hold older backups. Backups and saved versions made by v0.12.8 open as before.

**What the database step does.** On start, Ledgr moves its record of past upgrades onto a new, shorter list. It then removes the stored copy of each account's name, and builds the name when it shows it. No amount changes. If a step fails, nothing is changed and Ledgr doesn't start.

**To go back, you need the backup from before the upgrade.** v0.12.8 can't open a database that v0.13.0 has opened. Stop Ledgr, restore the dump into an empty database, then start v0.12.8. On SQLite, put your copy back in place, and first remove any `-wal` or `-shm` file the newer version left. What you entered after the upgrade isn't in that backup.

### Changed figures

All the households are made up.

- **An account's name can change once.** This is a name, not an amount. It applies to an account you never gave a name of your own. Say you added Alex's 401(k), and later renamed Alex to Alexander. Some lists still said "Alex 401k (Fidelity)". They now say "Alexander 401k (Fidelity)", as the rest of Ledgr did. Performance keeps the old name for earlier years.
- **On Savings, a hidden fund with no record for a past month is no longer counted as $0.** The hidden total shows a dash when no hidden fund has a balance for that month. Take a couple who hide a fund first recorded in March 2026. Its earlier months read $0.00, and now show "—". If only some hidden funds have a balance, the total stays and says so: "$7,730.00 part not recorded".

### Added

- **A page tells you which saved setting Ledgr can't use,** and links to where you fix it. Before, Ledgr used a default or the nearest limit, with a note. Only the pages that need the setting wait.
- **Tips open on a tap** on a phone or tablet. Tap anywhere else to close one.

### Changed

- **Ledgr stops if a newer Ledgr has used the database.** The log tells you to start the newer version again, or to restore the backup made before the upgrade.
- **A backup must come from v0.12.8 or later,** and from a version no newer than yours. Ledgr refuses any other before it changes anything.
- **A restore keeps a setting you can fix, and tells you to set it again.** It refuses a backup with a value no page can fix, and names the value. Before, it set some of them to a default.
- **"Activate" is now "Make active"** on every profile, as the notes already said.
- **With no Salary Profile active, each page says so and tells you to make one active.** They told you to add a salary or a job you already had.
- **The Projection has fewer notes.** Three about withdrawal splits are now one. The note that you save nothing shows only while someone still works, and the Social Security note shows once.

### Improved

- **Four wide tables are easier to read on a phone:** Performance, Historical, the Retirement table and the Savings projection. The first column stays in place as you swipe, and the edge fades where there is more.
- **On Profiles → Contributions, a phone shows each account's marks** under its name.
- **On a tablet, Savings' buttons wrap** and its monthly balances no longer run together.

### Removed

- **The code that opened data from before v0.12.8.** v0.12.8 is the way in for older databases and backups.
- **Notes about data v0.12.8 has converted,** such as a Roth basis below zero or a row whose account is gone.

### Fixed

- **Every page follows an edit at once.** Some kept the old figure for up to five minutes, or until you reloaded. Take someone who lowered a 401(k) from 12% to 10%. "Saved so far this year" stayed at $16,500, and the right figure was $14,300.
- **The Living Costs card sends someone with no job to Historical,** where jobs are added. It sent them to Paycheck.
- **On Savings, the "Projected" line reaches across the hidden funds' column.**

### If you run your own scripts

- **Any answer that needs the plan, pay, budget or contributions can now fail** with `PRECONDITION_FAILED`, and so can `performance.finalizeYear`. The saved settings to fix are in `data.storedProblems`.
- **New:** `version.listStoredProblems` (admin), `retirement.projectionOverrides.listUnreadableYears` and `retirement.projectionOverrides.deleteUnreadable`. **Removed:** `retirement.projectionOverrides.listUnknownTypeNotes`.
- **`paycheck.computeSummary`** has a new field, `lacksSalaryProfile`.
- **`projection.getProjectionMetadata`:** `settings.savedRouting` is new, and `inflationHeld` is gone.
- **`version.restore` and the import route** no longer return `valueNotes`.
- **`performance.computeSummary`, `netWorth.portfolioSnapshots` and `projection.readings.getTaxBuckets`** lose their notes about a basis below zero or a row that is gone.
- **`netWorth.computeSummary`** no longer returns `fiSpending.budgetIssues`.
- **`pnpm backup:import`** refuses a backup from before v0.12.8.
- **The `performance_accounts` table** no longer has the column `account_label`.

### Since v0.12.0

If you already run v0.12.8, you have all of this. The entries below have the examples and the amounts.

- **The retirement plan:** each Retirement Profile has one growth choice, which the plan and the Simulation both follow. Pay keeps up with inflation, and Social Security follows the age you start. The plan pays its own tax. It asks when something is missing, instead of guessing.
- **Pay and contributions:** Projected, Year-end and YTD mean the same thing on every page. Money in so far is one figure everywhere, and it says when part is estimated or missing. Goals are judged on a full year's pay.
- **Taxes:** the child tax credit, the Traditional IRA deduction and your W-4's Step 3 now count.
- **Home and net worth:** a home counts with or without a mortgage, and a new mortgage counts before its first payment. Net Worth Location takes off what you owe. The Wealth Score is Money Guy's.
- **Pages:** the Retirement page starts with the answer and the chart. Relocation shows what a move does to your FI target, your FI year and whether your money lasts. A new chat replaces the old one.
- **Setup and access:** first-time setup is new, and a new install asks for a one-time code from the server's log. An admin edits and a viewer looks.
- **Removed:** Gross-Up, Roth Bracket Overlay, Required Withdrawal Smoothing, Discretionary Withdrawal Order, "Maximize QCD", the ACA cliff warning, Living Costs Mapping and Overflow Priority.

---

# v0.12

## [0.12.8] - 2026-12-31

v0.12.8 converts the data that older versions of Ledgr stored. **For most people no figure moves when they upgrade.** The exceptions are under "Changed figures". The most common one is a home bought or refinanced in the last few weeks. A home can now count in your net worth without a mortgage. It upgrades from v0.12.7, v0.12.6, v0.12.5, v0.12.4, v0.12.3, v0.12.2, v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

**Don't skip this version.** v0.13.0 will open only databases and backups that have been through v0.12.8 or a later v0.12.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it. This is your only way back.
2. **If you have Roth accounts, look at Performance → Update Basis, or at Tax buckets & basis.** A note there may say that a saved figure is "below zero". If so, write down which account it is. The upgrade saves that figure as $0, and the note goes away.
3. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**While it upgrades:**

1. **Wait until the page opens.** Ledgr converts the database first, then the versions saved on the Versions page. It answers no page until both are done. For most people the saved versions take a few seconds. If you keep hundreds, or your server is slow, allow a minute or more. If the server stops halfway, start it again: it goes on where it stopped.
2. **Don't start v0.13.0 before that,** when it comes out. Start v0.12.8, wait for the page, then upgrade again.

**After you upgrade:**

1. **Reload every open Ledgr tab.** A page left open from before can show errors until you do.
2. **If you noted a Roth basis below zero, enter the real figure** on Performance → Update Basis. $0 is what Ledgr already counted, so no figure moves until you do. Nothing on the page will ask for it any more.
3. **If you own a home without a mortgage, add it on the House page.** If you had listed it under Other Assets, delete it there. Otherwise it counts twice.
4. **Look in the server's log for `saved_version_not_converted`.** Each such line names a saved version that Ledgr left as it was. v0.13.0 will refuse that one version. Everything else works.

**What the database step does.** It converts everything in one step. If any part of it fails, nothing is changed, and the version you ran before still starts.

**Where the originals go.** Before Ledgr converts a saved version, it writes the original to the backup folder, as a file whose name begins with `saved-version-`. The folder is the one you set in `LEDGR_BACKUP_DIR`, or `/app/data`. If neither can be written to, the files go to `/tmp`, and recreating the container loses them. Ledgr doesn't remove these files. They hold your data, like any backup.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the newer version left. The old version won't start on a database that v0.12.8 has opened.

**What about old backup files?** v0.12.8 opens backups from v0.8.15 on. Older ones may open too, but they aren't tested. From v0.13.0 on, an older backup needs two steps: import it with v0.12.8 on an empty database, then upgrade that database. Keep v0.12.8 if you hold backups you may want to open later.

### What can't be converted

A few things were stored in a way nobody can work out now. Ledgr leaves them as they are.

- **On Milestones, the year of "Investments save harder than you" can be too late.** Older versions counted your employer's money twice when they recorded it, and a recorded year never changes. There is nothing for you to do. Just don't rely on that year if an older version recorded it. Compare Years leaves it out.
- **A lump sum saved to a Roth account before v0.11.1** can sit in the Traditional part. If one does, delete it in Changes by year and add it again.
- **Roth conversions** are stored as one net total a year.
- **A closed year with an income of $0** can mean "none" or "not entered". An admin can clear it on Historical.
- **Bank transactions synced before v0.11.3** can be dated one day off.
- **A yearly Performance total left behind when an account changed type before v0.11.1** looks the same as one you typed. If it holds money, it now has a History badge.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**When you upgrade**

- **A new mortgage counts from its closing.** Ledgr used to count it from a month before the first payment, so a home bought in December was all yours until January. It now counts from two months before the first payment, the longest gap a lender leaves.
  - Take a household with $100,000 invested that bought a $400,000 home in December with a $200,000 loan, first paid on February 1. On December 31 their net worth read $500,000. It now reads $300,000.
  - If they refinance into $210,000 instead and enter the day the old loan was paid off, neither loan counted for a few weeks. Their net worth read $500,000. It now reads $290,000.
  - A year you already closed can move too, if a loan was first paid in the January or February after it.
- **A refinanced loan stops counting when the new one takes over.** If you left the old loan ticked Active and entered no payoff day, both counted.
  - Take the same home with a $250,000 loan refinanced into $210,000, first paid on December 1. Their net worth read $61,740.79. It now reads $290,225.00.
  - House, the Dashboard, Milestones and the refinance calculator now show the new loan. Liabilities shows the old one as paid off.
- **The Strategy Comparison runs every strategy with one Social Security choice.** This is the switch "Social Security comes out of this amount". It was stored once for each strategy, and the copies could differ. Your own plan keeps its choice and doesn't move.
  - It moves only if your strategy doesn't have the switch, as Fixed doesn't, and you haven't changed it since v0.9.5.
  - Take a person on Fixed who retires at 65 with $2,500 a month from Social Security at 67. For Required Withdrawal, the comparison showed $139,382 of average spending a year. It now shows $175,001.
- **An old joint IRA, HSA or 401(k) contribution gets one owner.** By law these accounts have one. Ledgr picks the person whose job pays it, then the account's owner, then the primary person. The money now shows on that person's card and in their savings rate.
  - One joint IRA or one family HSA counts the same as before.
  - Take a couple with two joint IRAs of $7,500 each and no account linked. Both go to the primary person, who has one $7,500 limit. They counted $15,000 a year. They now count $7,500. To fix it, give one of them to the other person on Contributions.
- **A closed year's tax split follows its own December 31 snapshot.** It used to show the split saved when you closed the year, even if you corrected the snapshot later.
  - Take a 401(k) of $1,600 at the close, corrected to $1,550 afterwards. Historical showed $1,600 of Traditional money. It now shows $1,550.
- **Historical shows the employer match typed for a whole category.** If a closed year's accounts held no match of their own, Historical showed $0. It now shows the same amount as Performance.
- **A home nobody entered shows a dash, not $0.** At the upgrade you can see this only on Assets, if you recorded home improvements but no home. No total moves.

**When you change something later**

- **A home counts without a mortgage.** Its value used to live on the loan, so a home owned outright was missing.
  - Take a household with $100,000 invested and a $400,000 home with no mortgage. Their net worth reads $100,000. Once they enter the home on House, it reads $500,000. The Wealth Score and the net worth milestones follow.
  - The home's price is also added to the cost basis of closed years that have a home value.
- **Deleting a mortgage no longer deletes the home.** Take the household above with $200,000 still owed. Their net worth is $300,000. Deleting the loan used to give $100,000. It now gives $500,000.
- **A return you typed for a closed year goes back to the formula when you edit that year's money.** Take a brokerage with 30.00% typed, whose gain is then edited from $200 to $125. It read 18.75%. It now reads 19.23%.
- **Making the other person primary keeps your Retirement settings.** They used to go back to the values from setup, with no message.
  - Take a couple earning $120,000 and $60,000 who set inflation to 3.5%. After the switch, their balance at 92 went from $8,193,105 to $5,075,283. It now stays at $8,193,105.
  - If you already made this switch, Ledgr keeps what your plan shows today. Check the Retirement settings once.

### Added

- **Your Home, a card on the House page.** It holds the purchase price and today's value. An admin can add, edit or remove the home.
- **A History badge on Performance.** It marks a year that counts money recorded for a whole category, not for one account.

### Changed

- **Changes by year belong to one Retirement Profile.** A lump sum added in one Plan used to be in every Plan. Today's changes are copied to each of your profiles, so no plan moves. Duplicating a profile copies them too. The planned events on the Brokerage page still belong to the whole household.
  - When a Contribution or Salary Profile can't be deleted, the message now names the Retirement Profile that uses it.
- **A plan says when no Contribution or Salary Profile is active.** It then counts no contributions or no pay. Until now it said so only when the saved choice was broken.
- **A mortgage no longer holds the home's price and value.** Your first mortgage asks for the home too, unless you have already entered it.
- **Assets shows the home's value but doesn't edit it.** Edit it on House. The old edit saved a figure that no page read.
- **In Settings → Integrations, "Mortgage Properties" is now "Home and Mortgages".** The home's value is there once. A budget app that fed it still does.
- **Settings outside today's limits show the value Ledgr uses.** Older versions let you save 35% inflation, for example. Ledgr already used 20% and showed a note. Now 20% is what's saved, and the note is gone.
- **Two refusals say plainly which Ledgr to start.** One is for a database last used by a version this Ledgr doesn't know. The other is for a backup from such a version. That one used to say only "An internal error occurred during import".
- **Paycheck's note about a January 1 check goes away once you answer it.** Pick either number of paychecks. The usual number used to leave the note there for good. To change your answer, go to Profiles → Salary. Ledgr asks again when another payday falls on January 1.

### Removed

- **On Performance, you can't type over a category's total when accounts stand behind it.** Edit the account. A total you typed over before is kept.
- **An old Account Routing for a working year is gone from Changes by year.** It did nothing. A note you typed on it stays.
- **Yearly limits marked "Not used by Ledgr" are gone from Settings.** No figure read them. The database keeps a copy.

### Fixed

- **After you switch profiles, the Dashboard's "Saved so far this year" changes at once.** It could show the old profile's figure for up to five minutes. Take someone on $85,000 who goes from saving 12% to 6%. It read $12,750 where $7,650 was right.
- **An old budget-app link no longer blocks changes to the others.** With two investment links that an old version had saved as "Pull" or "Both", Settings refused every change to your links.
- **Assets and the Dashboard show no mortgage line when nothing is owed.** It read "−$0.00", in red.
- **Historical no longer takes a property tax it won't show.** For a year entered on House, edit it there.
- **`pnpm backup:export` stops when the database is on another version.** It used to write a backup with the wrong version on it. If you schedule your own backups with it, update that copy of Ledgr together with the app.
- **Three packages are updated for security alerts.** They are used only to check and test Ledgr's code.

### If you run your own scripts

This is only for scripts that call Ledgr's API. `docs/API_ROUTERS.md` lists today's procedures.

**The home and its loans**

- `assets.getHome`, `assets.saveHome` and `assets.removeHome` are new. `assets.updateAsset` no longer takes `houseValue`.
- `mortgage.mortgageLoans.create` takes `home`. Loans lose `propertyValuePurchase`, `propertyValueEstimated` and `usePurchaseOrEstimated`.
- `mortgage.computeActiveSummary` no longer returns `owedFrom` on its loans.
- `assets.computeSummary` gives `houseValue` and `houseEquity` as null when no home is entered. `netWorth.computeSummary` gains `homeEntered`.
- `sync.getPreview` gains `portfolio.homeValue`. A link to the home's value has the `localId` `home`.

**Performance and net worth**

- `performance.updateAnnual` refuses a category that an account has a record in that year.
- `performance.updateAccount` no longer takes `annualReturnPct`.
- `netWorth.computeSummary` no longer returns `latestPerformanceYear`.

**Profiles**

- `retirement.retirementProfiles.setActive` is new, for admins.
- `contributionProfile.list` and `salaryProfile.list` return `isActive` on each profile.
- `settings.appSettings.upsert` refuses `active_retirement_profile_id`, `active_contrib_profile_id` and `active_salary_profile_id`. Use each kind's `setActive`.

**Retirement**

- `retirement.retirementSettings.upsert` and `list` lose eleven fields that nothing read. `docs/API_ROUTERS.md` has the procedures that are left.
- `retirement.retirementSettings.upsert` takes `ssInAmount` in place of `cpSsInAmount`, `enSsInAmount`, `vdSsInAmount`, `rmdSsInAmount` and `vpwSsInAmount`. It refuses null. It also refuses a person who doesn't exist.
- `retirement.retirementSettings.list` has one row for each profile. Its `personId` is null on new rows.
- `retirement.projectionOverrides.get`, `save`, `clear` and `listUnknownTypeNotes` need `profileId` for `accumulation` and `decumulation`. So does `retirement.retirementSalaryOverrides.create`.
- A saved change for a working year no longer takes `routingMode`, `accountOrder`, `accountSplits`, `accountCaps` or `taxTypeCaps`.

**Paychecks and links**

- `paycheck.computeSummary` contributions no longer return `allocationPriority`, and people no longer return `spousePersonId`.
- `sync.updateAccountMappings` refuses `push` and `both` on an asset or a loan.
- `jobs.setFirstCheckEarly` with `early: false` now saves that answer too. It, `jobs.list` and the job options of `salaryProfile.getById` return `firstCheckOnTimeYear`.

---

## [0.12.7] - 2026-12-31

v0.12.7 makes the view buttons (Projected, Year-end, YTD) mean the same thing on every page, and judges yearly goals on a full year's pay. It puts the answer first on the Retirement page. **If you had one job all year, no Retirement Contribution Cap, and pay that covers your spending, most of your figures don't move.** Access is simpler: an admin edits, and everyone else looks. It upgrades from v0.12.6, v0.12.5, v0.12.4, v0.12.3, v0.12.2, v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **If people sign in with Authentik, check who is in your Admin group.** Anyone outside it can only look after the upgrade, even if they could edit something before. Add the people who should edit.
3. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**After you upgrade:**

1. **Reload every open Ledgr tab.** A page left open from before can show errors until you do.
2. **If you typed a Retirement Contribution Cap in Changes by year, check that your contributions are entered.** The cap no longer saves anything by itself.
3. **Look at Settings → Access Control → Roles.** With Authentik on, it names the people who saved changes before, so you can see who may have lost the right to edit. A group change takes effect at the next sign-in.
4. **If you opened a demo inside your own Ledgr, that is gone.** The demo now needs a server of its own, started with `DEMO_ONLY=true`. A demo server you already run needs no change.

**What the database step does.** Coming from v0.12.6, there is none.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the newer version left.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**The retirement plan**

- **A Retirement Contribution Cap is only a cap.** This is the change you add in Changes by year. With no contribution entered, Ledgr used to save the whole cap each year, as if you had typed a savings rate. Now it only holds down what you entered.
  - Take a single person of 35 on $120,000 with $100,000 in a 401(k), a 15% cap from 2027 and nothing entered. Their saving in 2027 was $19,096. It is now $0. Their balance at the end of 2054 was $3,816,745. It is now $1,119,749.
  - The same goes for years after a switch to a Contribution Profile with nothing entered. The person above, saving 10% until 2035 and nothing after, ended with $3,673,193. They now end with $2,175,885.
  - If you have contributions entered for every working year, your Projection doesn't move. To save more, enter a contribution.
- **Coast FIRE no longer keeps saving after you stop.** With a cap typed, its test for when you could stop saving went on saving the cap, so the age came too early.
  - Take the person above with 15% entered, a 15% cap and $60,000 a year of spending in retirement. Ledgr said they could stop at 35. It now says 37, the same as with no cap.
- **In working years, the plan takes off the tax you really owe, not what your paychecks withhold.** It matters only when your pay doesn't cover your spending and the plan draws the rest from your accounts.
  - **It is largest for two people who both work on standard W-4s.** Each paycheck withholds as if it were the only one, so too little is taken, and Ledgr counted the rest as money to spend.
  - Take a couple of 35 and 34 who earn $95,000 and $70,000 and spend $11,500 a month. Their paychecks withhold $6,640 less than they owe. The plan drew $17,302 in 2026, and now draws $26,778. Their money ran out in 2077. It now runs out in 2065. Their success rate goes from 38.6% to 13.1%.
  - It also goes the other way. If your W-4 withholds too much, or you have children under 17 that it doesn't claim, the plan now draws less.
  - What to do: compare "Withheld so far" with the tax on the Taxes page. If too little is withheld, a new W-4 avoids a bill in April. It doesn't change the plan.
  - Paycheck, What-If and Budget still show the take-home your paychecks give you.
- **Working years use this year's filing status.** The one in your Retirement Profile now starts in the year withdrawals start. It used to cover your working years too. On Auto, nothing moves.
  - Take a single parent of 45 on $72,000 who spends $5,500 a month and files as Head of Household, with Single in the profile. With this and the change above, their balance at retirement goes from $526,824 to $559,391. Their money lasts until 2053, not 2051.
- **In the year you retire, contributions count months, as your pay does.** They used to count paychecks. Only a last day typed inside that year can move anything.
  - Take a person of 61 on $85,000 who saves 15% and stops on April 10, 2029. Their 401(k) gets $3,870 that year, not $3,751. Their balance at retirement goes from $764,858 to $765,003.
- **A Roth conversion is in whole dollars.** Ledgr also works out the sale that pays its tax in one step. Balances move by less than $50 in the retired couples we checked.
- **Only the paycheck reads the withholding tables.** If you edited one by hand in Settings, it no longer changes the Taxes page or your retirement plan. If you never did, nothing moves.
  - Take a single person on $150,000 with the 10% band edited to 30%. Their income tax on the Taxes page read $27,214. It is now $24,734.

**The view buttons**

If you have one job, and your pay and contributions stayed the same all year, only What-If moves. In YTD it now counts the paychecks paid and the money in so far. In every view its contributions now include a joint account's.

- **After a job change, each button counts the jobs it names.** Projected is the job you hold today, on its own paychecks this year. Year-end is every job this year. YTD is what they have all paid. Household Income had this backwards.
  - Take Sam, who left an $80,000 job on June 30 and started a $100,000 one on July 1. On November 1 their pay in Projected goes from $90,000 to $50,000. In Year-end it goes from $50,000 to $90,000, and in YTD from $37,500 to $77,500.
- **The Dashboard's income tax follows the buttons too.** Sam's in Projected goes from $8,990 to $3,220, the tax on $50,000 of pay. The tax you really owe is in Year-end and on the Taxes page. It doesn't move.
- **Yearly take-home and contributions follow the buttons on Paycheck and What-If.** What-If multiplied your next paycheck by a full year of paydays, whatever you pressed.
  - Take Cara, on $120,000, who raised her 401(k) from 5% to 20% on November 1. Her take-home in Projected goes from $86,815 to $74,530 on Paycheck. In Year-end on What-If it goes from $74,530 to $86,815.
  - Someone with two jobs at once now sees both in the year's take-home. For $120,000 and $40,000, it goes from $83,890 to $118,210.
- **Another tax year counts its own jobs, paychecks, contributions and limits.** On Paycheck, What-If and Taxes, picking 2027 used to change only the tax tables. With this year picked, nothing moves.
  - With 2027 picked, Sam's pay on the Taxes page goes from $90,000 to $100,000, and the income tax from $8,710 to $10,690. The take-home on Paycheck goes from $35,830, on 12 paychecks, to $71,660, on 24.
- **Brokerage's direct contributions follow the buttons.** "Direct contributions", "Total inflow" and By Account showed the Projected amount in all three.
  - Cara put $500 a month into a brokerage through October, and $1,000 from November. Year-end goes from $12,000 to $7,000, and YTD to $5,000.
- **In YTD, a total says when it leaves money out.** Totals on Contributions, Brokerage, Paycheck and the Dashboard now carry their accounts' marks: "estimated", "part not recorded" or "Not recorded". No amount moves, except that a $0 made only of missing money becomes "Not recorded".
  - Take someone with $13,500 recorded and an IRA that has no record yet. Their Retirement total read $13,500.00. It now reads "$13,500.00 part not recorded". If the IRA were their only account, $0.00 would become "Not recorded".

**Budgets and goals**

These are now judged on one thing: a full year at today's rate, whichever button you press. That means the jobs you hold today, counted as if you held them all year. If your job or your contributions didn't change this year, nothing moves.

- **The Dashboard's Budget & Spending card compares a full year's budget with a full year's pay.** Sam's take-home there goes from $65,125 to $71,380. Housing goes from 35%, above the range, to 32%, inside it.
  - If nobody has a job today, the card asks you to add one.
- **The Financial Checkup's savings rate no longer changes with the buttons.** Cara's read 26%, 8% or 5%, depending on the button. It is 26%.
- **Savings goals, housing, car payments, the income multiples and "money works harder" use a full year's pay.** They used this year's pay only, so a job that started in July was judged on half a year.
  - Take Noa, whose first job started on July 1 at $72,000. Housing goes from 50% of pay to 25%, which meets the rule. Her car payment goes from 13.3% to 6.7%, which does too. Her savings go from 2.8 times her pay, "on track", to 1.4 times, "behind".
  - To reach a 25% savings rate she needs $1,200 more a month, not $600.
- **With no job today, those rules say "Needs income".** Before, they used what an ended job had paid. A retired couple's Readiness compared their savings with $0 of pay.
- **Two jobs held at once both count** in Contributions, the savings rate, the Checkup and Milestones. Only the job that started first did.
  - Take Mia, with jobs at $60,000 and $20,000, who saves 10% at the first only. Her savings rate read 10%. It is 7.5%.
  - If she saves 10% at both, the room left under her 401(k) limit goes from $18,500 to $16,500.
- **The room left under a yearly limit counts the money already in.** The Dashboard's Retirement card took a full year at today's rate off the limit instead. Cara's room goes from $500 to $16,250. Milestones now counts what an ended job put in as well: Sam's room goes from $19,500 to $15,500.

**This year**

- **On December 31, a yearly amount still counts what you planned.** v0.12.6 switched to what you had recorded a day too early. Take a couple who plan $7,000 a year for an IRA and have recorded $1,750. On December 31 their room read $5,750. It now reads $500, as on December 30. From January 1 the year counts what you recorded. Closing the year on December 31 still saves the take-home of what you recorded.
- **An extra paycheck's take-home follows your 401(k) at once.** Ledgr saved the amount and missed money recorded later.
  - Take a job at $120,000 with $1,500 a paycheck into a 401(k) that reaches its limit. After $5,000 more was recorded, each extra paycheck read $2,964.73. It now reads $3,279.02.
  - If Ledgr can't work out a job's take-home, no amount shows. It used to show the last one it saved.
- **The total under your budget-app links counts only what is sent.** This is in Settings → Integrations. With IRAs of $50,000 and $30,000 and a $9,000 car linked, it read $89,000. It now reads $80,000. No balance moves.
- **A bank account you add again in SimpleFIN is counted twice until you merge it.** Ledgr used to pair it with the old one after a day, which was a guess that could delete a row. Now the Dashboard and Settings warn you.
  - A $50,000 account that comes back as $51,000 reads $101,000 until an admin merges the two in Settings → Integrations.

**The chat**

- **In a year the money runs short, the chat gives what the plan could pay,** as the Retirement page does. Take a single retiree with a $60,000 budget whose savings run out in 2070. For 2071 the chat said $60,000. It now says $21,600, their Social Security.

### Added

- **Spending and Gap to Retirement budget,** two columns for retirement years in the Retirement page's table. A line above it gives the first year's budget.
- **A one-time setup code for a new install.** Creating the first admin needs a code from the server's log, so nobody else can claim your Ledgr first. With Docker: `docker logs ledgr 2>&1 | grep setup_code`. An install that already has an admin never asks for it.
- **A line on each page the view buttons don't change,** while Year-end or YTD is pressed.
- **A line that says the Strategy Comparison is running.** The first time can take a few minutes.

### Changed

- **The Retirement page starts with the answer and the chart.** The settings are behind Adjust, and it stays open or closed as you leave it. One line shows what the page is using, with unusual choices in amber.
- **Two roles: an admin edits, a viewer looks.** The nine separate permissions are gone. A local admin is always an admin. With Authentik, the people in one group are admins.
  - A viewer now sees everything the pages show, including holdings, bank deposits and Brokerage goals. In the chat, a viewer can ask about single transactions. Keys, connections, sign-ins and backups stay with admins.
  - Only an admin can sync, apply a Plan, or export and restore a backup.
- **A backup no longer holds local admins,** and a restore never changes who can sign in.
- **The demo runs only as its own server.** Setup no longer offers it.
- **Setup asks for the admin last,** if you use Authentik and have no admin yet.
- **The pay-stub check only compares.** Each figure is Matches or Off, with both amounts. It no longer guesses a cause.
- **A budget-app link shows its one direction.** Investment accounts send, and everything else reads.
- **"Post-Retirement" shows a later change too,** in Profiles → Retirement: "8.3%, then 5.6% from 65". If the rate changes more than once, it shows the first and the last: "7.4% at 61, 6.7% by 72".
- **Buttons, headings, tables, warnings and tabs look the same on more pages.** A missing figure is "—". The last button of a restore or an import is now red, because it replaces your data.
- **Seven pages are easier to read on a phone.** Wide tables scroll inside their card. Savings → Manage and Portfolio's account settings now show each name there, and Settings → Integrations shows whole rows.
- **Screen readers now name the "×" buttons,** such as "Remove fund" and "Unlink".

### Removed

- **Overflow Priority is gone from brokerage contributions, and Projection Health no longer checks the contribution order.** Ledgr puts money where you entered it, so neither changes anything now.
- **The Overflow column and the "Retirement overflow" line are gone from the Brokerage page,** and the overflow badge from the Retirement page. Money over an IRS limit isn't saved anywhere else. It stays in your take-home pay.
- **Account Routing in Changes by year is for retirement years only.** One you saved for a working year is still listed. It no longer does anything, and you can delete it.
- **"Try the demo first" in setup, and Exit Demo.**

### Fixed

- **A backup or version that started during a restore could be saved empty,** on PostgreSQL. It looked like a good one. Now it waits for the restore. If you made one while a restore was running, make a new one.
- **The savings-rate tooltip on the Retirement page gives the real reason when nothing is saved.** It blamed your accounts and the IRS limits when no contribution was entered.
- **Retirement's and Performance's year tables fade at the edge when more columns are hidden.**
- **The Dashboard says the FI year once,** and an account named after its owner shows the name once.
- **The pay-stub check says "Nothing to compare."** when it skipped every figure you typed. It said they matched.
- **The Growth rate bar runs from today's age to the end of the plan.** Money Guy's change at 65 always looked halfway.
- **Trends' Projected FI Year names what is missing,** such as the growth choice, and links to it.
- **On Savings, Allocated is red only when it is more than the pool.**
- **The Retirement chart's marks no longer print over each other.** The legend explains each one.
- **A required withdrawal on the Retirement page names the person.** For some households of one it said "Account owner".

### If you run your own scripts

This is only for scripts that call Ledgr's API. `docs/API_ROUTERS.md` lists today's procedures.

**Who may call what**

- Every procedure that saves something needs an admin, except three: creating the first admin, choosing a demo profile and recording a milestone. So does exporting or restoring a backup.
- `settings.createLocalAdmin` requires `setupCode`.
- `settings.rbacGroups.get` returns `{ adminGroup, pastEditors }`, and `save` takes `{ adminGroup }`.

**The Projection:** `projection.computeProjection`

- It no longer returns `firstOverflowYear`, `firstOverflowAmount`, `firstOverflowAge`, `brokerageContribution`, `brokerageRampContribution`, `grossedUpNeed`, `totalTaxAdvSpace`, `workContributions`, `rmdReassignedAmount`, `unchargedOneTimeExpenses`, `irsGroupLimits` or `settings.returnAfterRetirement`.
- A working year loses `overflowToBrokerage`, its accounts lose `overflowContribution`, and its slots lose `cappedByTaxType`.
- A working year's `config` loses `routingMode`, `accountOrder`, `accountSplits` and `taxTypeCaps`. They are ignored if sent in `accumulationOverrides`.
- A working year has `noRetirementContribution: true` when no retirement contribution is entered. Otherwise the field is absent.
- Its Projection Health part no longer has `accumulationOrder`.
- `returnRateSummary.postRetirementRate` is now `postRetirementRates`, the rates by age in retirement. `returnRateSummary` also gains `currentAge`.

**Contributions**

- `contribution.accounts.create` and `update` no longer take `allocationPriority`. They ignore it if sent. `contribution.accounts.list`, `create` and `update` still show the stored number, which nothing reads. A later version drops it.
- `contribution.computeSummary` no longer returns `allocationPriority` or a person's `periodsPerYear`. It gains `checkRoom`, the room each paycheck has left. `salary`, `bonusGross` and `totalCompensation` count every job held today.
- In its `perContribData`, each row gains `employerMatch`, with one amount for each view.
- It takes `taxYearOverride`, as `paycheck.computeSummary` does. Both take `isFullYear`, for a full year at today's rate.

**Paychecks and savings**

- `paycheck.computeSummary` gains `householdIncomeViews` and `projectedTax`. A person loses `blendedAnnual` and `otherJobsWithheld`.
- `GET /api/paycheck/net-pay-renewal` is gone. Nothing needs renewing.
- `budget.computeActiveSummary` no longer returns `budgetIncomeAdjustmentThisMonth`.
- `savings.computeSummary` no longer returns `efundMonthsCovered`. Use `efund`. An extra paycheck that isn't settled yet has text as its `id` in `plannedTransactions`.
- `savings.extraPaycheckRouting.save` no longer fails when the take-home can't be worked out.

**The demo**

- `demo.deactivateDemo` is gone, and `demo.listProfiles` returns only `profiles`. Both the list and choosing a profile are refused on a server without `DEMO_ONLY=true`.

---

## [0.12.6] - 2026-12-30

v0.12.6 removes four retirement settings that repeated others or hid a cost, and corrects several figures. **If you never changed those settings, most plans don't move.** Only a brokerage account can now be Portfolio money, so a 401(k) or IRA marked that way counts toward retirement. It upgrades from v0.12.5, v0.12.4, v0.12.3, v0.12.2, v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** The database step below can't be undone in place, so this backup is the only way back. On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **Write down the figures you want to compare,** such as your retirement balance and success rate. If you use any setting named under "Removed", note it too. It is no longer shown after the upgrade.
3. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**After you upgrade:**

1. **Reload every open Ledgr tab.** A Retirement page left open from before shows errors until you do.
2. **If your Withdrawal Routing is Waterfall, look at your plan.** The Roth Bracket Overlay switch is gone, and your plan now follows your Withdrawal Order. To go back to drawing up to a tax bracket first, choose Bracket Filling in Profiles → Retirement. It is the closest match. Some plans get their old figures back, and some don't.
3. **If you marked a 401(k), 403(b), IRA or HSA as Portfolio, check it.** It is now Retirement money, on every page and in past years. Brokerage accounts keep the category you gave them.

**What the database step does.** Coming from v0.12.5, Ledgr runs one step on start, by itself. If it fails, nothing is changed and Ledgr doesn't start. The container log says why. Restoring an older backup does the same.

- **Tag 0020: turns retirement accounts marked Portfolio into Retirement money,** with their contributions, their past balances and their Performance history. A closed year's total doesn't change, only how it splits between the two.
- **It can ask you to fix one thing first.** It stops if one job has two active accounts of the same type, one marked Retirement and one Portfolio, and both have an employer match. The log says so, but gives row numbers, not names. Start your old version again and open Portfolio → Account & Contribution Settings. Set Match Type to none on all but one of them, then upgrade again.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**The retirement plan**

- **A plan always pays its own tax.** With the old Gross-Up switch off, tax came out of what you live on. Now the plan withdraws enough to cover it.
  - Take a single person of 45 on $120,000, with the switch off. Their spending in the first retired year was $83,166. It is now $90,755, their full budget.
  - A plan with the switch on doesn't move.
- **On Waterfall, your plan now follows your Withdrawal Order.** With the Roth Bracket Overlay on, Ledgr used its own order and ignored yours.
  - This moves your plan if you chose Waterfall and the overlay was on. An upgrade turned it on for everyone who had saved retirement settings before v0.11.1. Bracket Filling, the default, doesn't move.
  - Take a single person who retires at 48 on a $1,000,000 brokerage account and $600,000 in IRAs, and draws the brokerage first. Their 2038 withdrawal was $93,675. It is now $85,546.
  - Tax on their withdrawals over the whole plan was $108,041. It is now $88,245. They end with $1,445,967, up from $1,366,851.
  - To draw up to a tax bracket first again, choose Bracket Filling. It may not bring back every figure.
- **Ledgr no longer converts to Roth unless Roth Conversions is on.** Required Withdrawal Smoothing could convert with it off.
  - Take a retired couple of 67 and 65 with only Smoothing on. They stop converting $63,452 in 2026. They end with $1,655,370 in today's dollars, up from $1,568,892.
  - With both on, conversions now stop at the rate you chose.
- **When Roth and brokerage withdrawals are both free of tax, Roth now goes first.** This moves only a plan that was set to use brokerage first.
  - Take a retired couple who spend 1.5 times their budget. Their success rate goes from 13.1% to 12.9%.
- **A lump sum in a retired year pays that year's spending first.** It applies to cash put into a Retirement brokerage. A household that needs $40,000 and gets $30,000 now withdraws $10,000, not $40,000.
  - A strategy that sets the withdrawal from your balance still puts it all in the account, unless "Social Security comes out of this amount" is on.
- **Salary Cap is in today's dollars,** so it rises with inflation. A $105,000 cap is $114,736 three years from now at 3%.
- **A Roth conversion's tax comes from all of a couple's Retirement brokerage accounts, by balance.** It used to come from the converting person's account first.

**Medicare surcharge**

- **A plan that starts retired charges a conversion's surcharge once.** It was charged again in the first two years. Take a retired couple of 67 and 65 who convert up to the 24% bracket with no surcharge limit. Their surcharges were $53,429 over the plan. They are now $27,545.
- **The surcharge reads retired years only.** Medicare looks at income from two years before, which was often your pay. When you retire, Medicare lets you ask it to use your lower income, on Form SSA-44. Ledgr now assumes you do.
  - Take a single person of 64 on $220,000 who retires at 67. Their surcharges go from $13,772 to $0.

**Portfolio and retirement money**

- **A 401(k), 403(b), IRA or HSA is always Retirement money.** With $400,000 in a 401(k) and $100,000 in an IRA marked Portfolio, your retirement money read $400,000. It now reads $500,000.
  - If an account you had marked Portfolio shares a job with another account of the same type, the two now share the employer match.

**This year and past years**

- **On December 31, a yearly amount counts what you recorded, not what you planned.** Take a single person on $120,000 who planned $6,000 for a 401(k) and recorded $5,000. Contributions' Year-end read $6,000. It now reads $5,000.
  - The year's taxable pay follows, and so does the take-home saved when you close a year.
  - If you recorded nothing, the plan still shows.

**Strategy Comparison**

- **Every strategy follows your one Social Security choice.** Before, the others ran with it off. Take a retired couple on Constant Percentage with the choice on. Endowment's first-year spending read $107,557, and now reads $62,500. Your own plan doesn't move.

### Added

- **The tax behind each retired year,** for everyone. Point at a year's tax on Retirement to see taxable Social Security, the capital gains rate, the Roth conversion and its tax, and the Medicare surcharge.
- **A note on a year when your brokerage can't pay a Roth conversion's tax.** It says how much was converted, and how much would have fit.
- **Changes by year can switch a person to a Salary Profile again.** Choose "From salary profile".
- **"Same as Bracket Ceiling"** as a Roth conversion rate, at any time.

### Changed

- **Withdrawal Routing on the Retirement page is now a summary of what you saved.** Change it in Profiles → Retirement. Before, a change made there lasted for that visit only, so pages could disagree.
- **Your Social Security choice stays when you change spending strategy.**
- **The Medicare surcharge limit on conversions moved** from Healthcare to Roth Conversions. It shows while conversions are on.
- **Category is asked only for a brokerage account.**

### Improved

- **The Bracket Ceiling list shows your own bracket tops.** It showed a couple's to everyone. The 12% bracket now ends at about $133,000 for a couple and $67,000 for a single person in 2026.
- **Bracket Ceiling's recommendation names the years that keep their own conversion rate.**

### Removed

- **Four retirement settings:** Gross-Up, Roth Bracket Overlay, Required Withdrawal Smoothing and Discretionary Withdrawal Order.
- **Tax Preference per Account,** on the Retirement page. It was never saved.
- **The "Recommended" star on a spending strategy,** and the "A common starting point" note. They came from a rule of thumb with no source.

### Fixed

- **Contributions, in Projected, lists a job that ended or a contribution you switched off.** The money was in the limit bar but not in the list. Totals don't change.
- **"How contributions & distributions are projected" names your saved Withdrawal Routing.** It could say Bracket Filling whatever you had saved.
- **A lump sum in Changes by year asks for its year once.** The second answer was ignored.

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `retirementSettings.upsert` no longer takes `grossUpForTaxes`, `rothBracketOverlay`, `discretionaryWithdrawalOrder`, `rmdSmoothingEnabled` or `rmdSmoothingMaxBracketTarget`. It ignores them if sent. `rothBracketTarget` can't be null.
- The projection procedures no longer take `decumulationDefaults`, and refuse a request that sends it. They use the saved settings.
- A projection's answer no longer has those settings, or `effectiveLimit`, `cappedByAccount` and `portfolioRothContribution` on a year's accounts. `accountCaps` is accepted and ignored.
- An account save ignores `parentCategory` for a 401(k), 403(b), IRA or HSA, and saves Retirement.

---

## [0.12.5] - 2026-12-30

v0.12.5 gives each Retirement profile one growth choice, and both the plan and the Simulation grow at it. **After the upgrade a profile shows no plan until you make that choice.** Most retirement figures will change. The same plan now always gives the same success rate. The Wealth Score is Money Guy's own. It upgrades from v0.12.4, v0.12.3, v0.12.2, v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **Write down the figures you want to compare,** such as your retirement balance and success rate. The old plan can't be shown again after the upgrade.
3. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**After you upgrade:**

1. **Choose what each Retirement profile grows at.** Go to Profiles → Retirement and answer "What should each Retirement profile grow at?" Until you do, that profile has no plan and no Simulation, and other pages show a dash for its figures. You can change the choice later. Ledgr doesn't pick for you:
   - **Balanced, More stocks or Fewer stocks** grow at what that mix of investments typically earns. The question names the mix your Simulation ran on until now. Choose the same one to keep your Simulation close to where it was.
   - **Money Guy** grows at the yearly rate Money Guy publishes for the primary person's age today, and at 5.5% from the year they turn 65.
   - **Your rates by age** grows at rates you type. If you typed growth rates in Settings before, they are kept, and this is the choice that goes on using them.
   - **Custom** grows at a mix you type yourself.
2. **If you typed limits on a year's return, they no longer apply.** They were "Return Clamp Bounds", in the Simulation's assumptions. Your success rate can move if your limits were tight.
3. **Sort the budget lines Ledgr couldn't sort.** The Budget page asks "What does each line count as?" and suggests an answer from each line's name. Until then, the Dashboard's Budget & Spending card shows them as "Not sorted yet".
4. **The first projection and Simulation take longer,** because Ledgr calculates them again. On one CPU, the first strategy comparison can take a few minutes.

**What the database steps do.** Coming from v0.12.4, Ledgr runs two steps on start, by itself. They run together: if one fails, nothing is changed and Ledgr doesn't start. The container log says why. Restoring an older backup does the same, and asks the same question about growth.

- **Tag 0018: adds an empty growth choice** to each Retirement profile.
- **Tag 0019: adds "Counts as" to each budget line,** and fills it in once from your Living Costs Mapping. If you never saved one, it uses the default list. No amount changes.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**The retirement plan and the Simulation**

- **Both now grow at the profile's one growth choice.** Before, the plan grew at one set of rates and the Simulation at another, so one page could give two answers.
  - Take a single retiree of 70 who spends $42,000 a year. The plan said the money runs out in 2050, while 68% of Simulation runs lasted. On Balanced the plan now lasts through 2050, with $72,281 left. The success rate stays at 68%.
  - On Money Guy the plan still runs out in 2050, and the success rate falls to 45%, so the two agree.
  - Take a single person of 45 on $120,000. Their retirement balance was $1,208,455. It is $1,481,864 on Balanced and $1,433,145 on Money Guy.
- **Money Guy's rate is the one Money Guy publishes.** The primary person's age today sets it: 10% at 20 or younger, 0.1 points lower for each year of age, and 5.5% at 65 or older. It holds until the year they turn 65. It used to fall every year of the plan.
  - A dollar invested at 30 was worth $11.76 at 65. It is now worth $23.06, as in Money Guy's own table.
  - From the year they turn 65, the plan grows at 5.5%. This change at 65 is Ledgr's own step: Money Guy publishes one rate by the age you start, not a rate for each later year.
  - Each January the starting rate drops a little, until age 65. So the same plan reads a little lower each year.
- **On Your rates by age, the plan doesn't move and the Simulation comes to it.** Take the retiree above, with 7% typed until 65 and 5% after. Their success rate was 68%, and is now 33%.
- **The inflation and asset class returns you type now move the plan too.** On a mix, they moved only the Simulation before.
- **The same plan always gives the same success rate.** It could move by about 2.6 points for no reason. Each Simulation now runs 1,000 trials, up from 500, on the same made-up markets every time. A Trials number you saved stays.
- **Coast FIRE's Simulation follows the same rules,** so its age can move. A single person of 28 on $65,000 read 45. They now read 44 on Balanced and 40 on Money Guy.

**Net worth**

- **The Wealth Score is Money Guy's.** It is your net worth ÷ (your age × your income ÷ (10 + years until 40)). Income is averaged over the last three years. 1× is average and 2× is prodigious.
  - Take a single person of 46 on $120,000 with $510,000 and one year on record. Their Wealth Score read 425%. It now reads 0.92×, "Below average".
  - The old percentage is still there and hasn't changed. It is now called "Net worth vs. income earned".
  - A year with no income has no score.
- **Children, and a parent without pay, no longer count in a household's average age.** Take a couple of 39 and 37 with two small children, $150,000 of income and $500,000. Money Guy's score read 4.33×. It now reads 1.05×.
  - The age a joint debt is judged at follows the same rule. So does the high-income line Ledgr suggests before you set a filing status.

**Spending**

- **The Dashboard's Budget & Spending card uses Dave Ramsey's published ranges,** and adds up each budget line by what it counts as. Before, it matched category names, and a category you renamed dropped off the card.
  - Take a couple with $6,000 of take-home a month, a $2,100 mortgage and $150 of house upkeep. Housing read 35%, on target. It now reads 38%, above the range, because repairs count as housing.
  - Giving and Saving are goals now. They are met when they reach the range, not when they stay under it.
  - Water now counts as Utilities and education as Personal, unless you saved a mapping of your own.
  - The ranges are shares of take-home pay, so the Gross view no longer shows them.

### Added

- **"Counts as" on each budget line,** on the Budget page. Set one line, or a whole category with "Set all…".
- **"Your rates by age"** as a growth choice, with its table on the profile. An admin edits it. There is one set of rates for the household.
- **Your Retirement budget** in the Simulation's assumptions and in the printed report.
- **The growth choice and its rate** in the printed report.
- **Ledgr's own result beside each benchmark,** under "Full validation evidence" on the Retirement page.

### Changed

- **A row on the Budget & Spending card opens** to show the budget lines behind it.
- **"2,500" and "5,000" trials say they take a few minutes.**
- **The strategy comparison runs every strategy at your saved Trials,** up from 200. Your own strategy shows the same rate as the page.
- **A failed Simulation, strategy comparison or Coast FIRE run says so** and offers Retry.

### Improved

- **The Dashboard loads faster with bank feeds linked.** With ten feeds and a long history, the first load went from 2.7 seconds to 0.6 in our test.
- **A long Simulation is no longer cut off behind NGINX.** NGINX closes a quiet connection after 60 seconds, so Ledgr now sends a signal while it works.

### Removed

- **The growth rate table in Settings,** and the switch that centred the Simulation on it. The table is now on the profile.
- **The limits on a year's return** ("Return Clamp Bounds").
- **Living Costs Mapping in Settings.** "Counts as" on each budget line replaces it.
- **The separate AAW Score,** and the checkbox that averaged salary over three years.
- **The warning that typed growth rates look high,** and the line on why the plan and the Simulation differ.

### Fixed

- **On PostgreSQL, the budget lines in the Sync preview keep the order you entered them in.**

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `growthRates` is gone. `growthModel.setGrowthChoice` replaces `growthModel.setGlidePath`. `growthModel.saveTypedRates` and `growthModel.listUnanswered` are new.
- A projection for a profile with no growth choice answers `notConfigured` with `no_growth_choice`. One with no typed rate for today's age answers `no_typed_rates`.
- `projection.updateClampBounds` is gone, and a Simulation's `simulationInputs` no longer has `returnClampMin` and `returnClampMax`.
- `projection.computeSimulation` and `projection.computeStrategyComparison` no longer take `forceRefresh`.
- `netWorth.computeSummary`, `listHistory` and `computeDetailedHistory`: `wealthScore*` is now the multiple, `vsIncomeEarned` holds the old percentage, `scoreIncomeNeeded` is a list of years, and `aawScore*` and `lifetimeEarnings` are gone.
- `budget.updateItemsCountsAs` is new, and a budget line has `countsAs`.

---

## [0.12.4] - 2026-12-30

v0.12.4 gives you one figure for money in so far this year, and one rule for the room left under each IRS limit. A new chat replaces the old one and answers many more questions. Net Worth Location now takes off what you owe. **Some figures will change,** above all the room on Contributions after a raise in saving or a job change. It upgrades from v0.12.3, v0.12.2, v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **If you use the chat, decide whether it may send single transactions.** The new chat can send them to Anthropic, store names included. If you don't want that, switch off "Chat on" in Settings → Integrations → Chat before you upgrade. If you never saved an Anthropic API key, the chat is off and nothing is sent.
3. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**After you upgrade:**

1. **Save Update Performance once, with every account up to date.** Each account now keeps the day its money is recorded through. The upgrade gives this year's accounts the one day Ledgr had for all of them. An account you hadn't updated by then stays off until you save it.
2. **If your plan has an employer match, check "Employer added" on Update Performance.** If you typed only a total, Ledgr counts the match as your own money, so your room reads too low.
3. **If someone works past 65 and pays into an HSA, check "Medicare starts" in Settings → People.** Left empty, it means the month they turn 65. Type the month if their Medicare starts later.
4. **If you are paid weekly or every two weeks, look for a note on Paycheck.** It shows in a year with 27 or 53 paychecks, or when a payday falls on January 1. If that check was paid in December, an admin can pick the right count.
5. **A contribution close to its IRS limit can be refused the next time you save it.** In a year with 27 or 53 paychecks, an amount per check now counts every check. The message says the most you can enter.
6. **The first projection and Simulation take longer,** because Ledgr calculates them again.

**What the database steps do.** Coming from v0.12.3, Ledgr runs four steps on start, by itself. They run together: if one fails, nothing is changed and Ledgr doesn't start. The container log says why. Restoring an older backup does the same.

- **Tag 0014: adds the day each Performance row is recorded through,** and fills it in once. No amount you typed changes.
- **Tag 0015: adds an empty "Medicare starts" month** for each person.
- **Tag 0016: turns "Scales with salary" into "Grows with limits"** on each 401(k), 403(b), IRA and HSA. They always grew that way, so no figure moves.
- **Tag 0017: adds an empty column to jobs,** for a January 1 check that was paid in December.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**Money in so far this year**

- **Every page reads one figure for it.** It is what Performance records for each account, plus the plan on the paychecks since then, marked "estimated". Before, saving one account moved the others.
  - Take a couple on $95,000 and $70,000 who last updated Performance on June 30. On July 15 they read $12,661.65, which fell to $12,138.46 once they saved one account. Both now read $12,761.54.
- **A contribution linked to no tracked account counts too.** One person with a Roth IRA, an HSA and a joint brokerage read $0 on June 30. They now read $3,650, estimated.
- **An amount typed as once a year reads "Not recorded" until Performance has money for it.** Ledgr can't tell when it goes in. This includes a 401(k) typed as dollars a year.
- **This year's contribution rates on Trends no longer dip when you save one account.** They are money in so far divided by pay so far. The couple above read 14.18%, or 13.66% after saving one account. They now read 14.36%.
  - Compare Years and the chat read the same rate. Finished years don't change.

**Room under an IRS limit**

- **Room is the limit, less the money in so far, less what your plan adds on the paychecks left.** Ledgr used to read today's rate as if you had it all year.
  - Take someone on $120,000 who saved 5% since January and goes to 20% on November 1. Their 401(k) counted $24,000 toward the limit, and now counts $8,250. The Projected view still shows $24,000, because it is today's rate all year.
  - Going to 50% was refused as $35,500 over the limit. It now saves, because the year comes to $12,750.
  - The year's tax and take-home follow the same money.
  - If Performance has nothing recorded, a raise in saving still reads as paid all year.
- **Room counts the job you left this year.** With $6,000 in at the old job and $7,200 planned at the new one, room read $17,300. It now reads $11,300.
- **A 401(k) and a 403(b) share one limit.** Take someone with $6,000 for the year in a 401(k) and $3,000 in an earlier job's 403(b). The two cards read $18,500 and $21,500 of room. Both now read $15,500.
- **No HSA money counts for months on Medicare.** Someone who turns 65 in June 2026, with self-only coverage, read a limit of $5,400. It now reads $2,250 for 2026 and $0 for each later year. The Projection's later years follow it.
- **A couple who each had a family HSA at work, and both left in one year, share one family limit.** They read $11,666.66, and now read $5,833.33.
- **Ledgr no longer checks the limit on your money and your employer's together.** Only a very large employer contribution reaches it. With $60,000 from the employer, your own 401(k) money was held to $12,000. It is now held to $24,500, and a line on Contributions says what isn't checked.

**Pay**

- **In a year with 27 or 53 paychecks, the extra one is an ordinary paycheck.** It took nothing for a 401(k), IRA or HSA. On $140,000 with 10% into a 401(k), the year read $14,000 and now reads $14,538.46.
  - At a limit, the money is spread over all the checks. $24,500 over 27 checks is $907.41 each.
  - An amount typed for the month or the year stays as typed. A flat yearly amount from the employer is spread over the year's checks too.
- **HSA money you paid in from the bank is taken off your taxable income.** Take an HSA paid through payroll, with $1,500 more recorded from the bank. "HSA paid outside payroll" on Taxes read $0, and now reads $1,500.
- **An extra paycheck that no savings rule covers is no longer counted as saved.** With three extra $1,500 paychecks and a rule that covers one, the Dashboard's Extra Paycheck read $4,500. It now reads $1,500, and the rest is in Unallocated.
- **Closing a year saves a take-home that follows the money recorded.** Take someone on $120,000 whose plan is 5%, or $6,000, with $5,000 recorded for the whole year. It saved $88,570.08, and now saves $89,350.08. Years you already closed don't change.

**The retirement plan**

- **A contribution stops at its IRS limit, and the rest stays in your pay.** The Projection used to invest the rest in a brokerage account. Someone of 47 with $36,000 a year typed into a Roth 401(k) read $36,000 saved in 2026. They now read $24,500.
- **When the first year falls short and saving is cut, only the paychecks left count.** One single person of 45 on $120,000 read $28,900 of paycheck saving in 2026, and now reads $27,695.83.
- **The plan's first year follows the changes above,** so later balances can move a little.

**Net worth**

- **Net Worth Location takes off what you owe.** The house counts as home equity, other debts are a minus line, and percentages are shares of your net worth. Net worth itself doesn't change.
  - Take a $680,000 house with a $456,396.14 mortgage, and a net worth of $881,603.86. The house read 51%. It now reads 25%, as $223,603.86 of home equity, and investments go from 46% to 70%.
  - With other debts, what you own can add up to more than 100%. The debts bring it back to 100%.

**Spending**

- **Expenses' store search no longer reads $0.00 for years before your budget app had any spending.** They read "Before the app's history". It happened when a car or a house you track there has older entries.

### Added

- **A new chat replaces the old one.** It searches your data, reads the pages' own answers and does its own arithmetic. On 20 ordinary questions about a made-up family it got 18 right, and the old one got 5.
  - **Ask it about** your spending by store, month or category, your money in so far, the room left under a limit, or several changes to your plan at once. It can't change your settings or data.
  - **It needs an Anthropic API key.** It stays off until an admin saves one in Settings → Integrations → Chat, and it is always off on a demo. A key you saved before still works.
  - **What is sent:** each question goes to Anthropic, with the names, figures and single transactions its answer needs. A transaction's row can hold its date, payee, category, account and amount.
  - **What is held back:** no lookup sends a saved password, token or key, or a full birth date. No search can read a transaction's memo or the notes you typed. Names and amounts are sent as they are.
  - **Who can see it:** anyone signed in can see single transactions through the chat, even though no page lists them. Fund holdings need the Portfolio permission.
  - **Nothing double-checks its figures, and it can be wrong.** "What I looked at" under an answer shows where it came from. Check a figure that matters on its page.
  - Help's "Is the chat secure?" lists what each lookup sends.
- **A note on a year with 27 or 53 paychecks,** on Paycheck and in the Salary Profile's pay schedule. It says which paydays Ledgr counted. When a payday falls on January 1, an admin can pick the count. One pick sets both years.
- **"Medicare starts" for each person,** in Settings → People. The Medicare surcharge counts from the same month.
- **Mortgage, Home equity and Other debts** in Spreadsheet View's "Net Worth Year over Year", and Other debts on the Dashboard's Net Worth card.
- **A "Not assigned" line on Savings,** under Paychecks & Growth, for each extra paycheck that no rule covers.
- **"Social Security not entered" beside Net Worth's FI target,** when it follows the Retirement budget.
- **A line beside "Employer added" on Update Performance,** when your plan has a match and the field is $0.

### Changed

- **Year to date says how sure an amount is:** "estimated", "part not recorded" or "Not recorded". "Maxed out" and "Target met" don't show while part of the amount is an estimate.
- **A contribution you switched off this year keeps a line** for the money it put in.
- **The Dashboard's "on its way" amount is gone.** "Saved so far this year" now includes that money and says how much is estimated.
- **"Contribution scaling" on a 401(k), 403(b), IRA or HSA** offers "Grows with limits" and "Fixed dollars". "Scales with salary" stays for brokerage accounts.
- **"Retirement Contribution Rate" is now "Retirement Contribution Cap",** in the Projection's changes by year. It only holds saving down, as before.
- **A tax year is saved whole.** In Settings → Reference Data → Tax Data, "+ Year" copies every figure, and you edit each in place. A save that would leave one out is refused and names it.
  - If a year you added by hand lacks a limit, Ledgr fills it from the nearest year it ships when it starts.
- **The chat may look up to 20 things for one question,** up from 8. A number you saved stays.

### Removed

- **The old chat, with its check on each figure.**
- **"Copy from" and the separate delete buttons in Tax Data.** One "Delete" removes a whole year you added.
- **The notes about a limit missing from the tax data,** on Paycheck, Contributions, the Projection and Taxes.
- **"Outdated" on this year's contribution rates** in Spreadsheet View.

### Fixed

- **Spreadsheet View's two ring charts no longer name a year.** They always show today's figures.
- **An open Net Worth page follows a Salary or Retirement Profile you switch in the header.**
- **The example text for a paycheck deduction no longer suggests an HSA.** One entered there skips the HSA limit.

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `projection.readings.getPlanWhatIf` is replaced by `projection.computePlanChange`, which takes several changes at once.
- `/api/chat`: the answer event also lists what was looked at. `chat.getDataRows` and `chat.listDataTables` are new.
- `jobs.setFirstCheckEarly` is new, for an admin. A job has `firstCheckEarlyYear`, and a person has `medicareStart`.
- `contribution.computeSummary`: cards carry `soFar`, `isLimitMissing` is gone, and an account's limit is a number, never null. The savings pace total has `estimated` in place of `unposted`.
- A saved SimpleFIN fill sends each row's `filled` day in place of `baselines` and `estimatedThrough`.
- `netWorth.computeDetailedHistory`: each year has `contributionRates` in place of `paySoFar`.
- `settings.contributionLimits`, `taxBrackets`, `ltcgBrackets` and `irmaaBrackets` have no `create`. Use `settings.taxData.addYear`, which returns nothing. Their `update` takes the id and the figure.
- `settings.taxBrackets`, `ltcgBrackets` and `irmaaBrackets` have no `delete`. `settings.taxData.deleteYear` deletes a whole year you added.
- `settings.contributionLimits.delete` refuses a limit its year needs.

---

## [0.12.3] - 2026-12-29

v0.12.3 makes Ledgr ask when something is missing, instead of guessing. Social Security nobody typed is now "not entered", and a missing filing status gets a question instead of tax figures. Ledgr says beside the number what it doesn't cover. It now counts the child tax credit, and first-time setup ends with a first answer. **Some plans' figures will change,** above all if you list a child in People or have an HSA. It upgrades from v0.12.2, v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**After you upgrade:**

1. **Check Social Security on Retirement.** Ledgr can't tell a stored $0 from an amount nobody typed, so every $0 becomes "not entered". Your figures don't change, but the plan now says the amount is missing. If someone really gets none, type 0 once.
2. **Check that a filing status is set, on Taxes.** With none there or in your Retirement Profile, the plan shows a question and no figures. It used to tax you as Single.
3. **If you have children under 17, type their birth years on Taxes.** Ledgr then counts the child tax credit. If your W-4 has an amount in Step 3, type it on Paycheck too. Until you do, nothing changes.
4. **If you aren't married and both of you have pay, expect no tax figure.** Ledgr works out one tax return. If you are married and file together, set the filing status to Married filing jointly.
5. **If you had "Maximize QCD" on, add your giving to the Retirement budget.** The setting is gone, and the plan no longer counts those gifts. The marketplace insurance (ACA) check is gone too.
6. **Check accounts you added partway through a year you haven't closed.** Nothing changes until you press a button, and closed years don't change. Look in Update Performance:
   - An account you already had starts that year at $0, so its first balance can read as a gain. If so, press the button that begins "Had it before".
   - In your first year with Ledgr, an account you opened later can read as a loss. If so, press the button that begins "Opened it in".
7. **Open your saved Relocation comparisons.** Ledgr now refuses three kinds, listed under Changed. A saved one opens with a message that says what to fix.
8. **The first projection and Simulation take longer,** because Ledgr calculates them again.

**What the database step does.** Coming from v0.12.2, Ledgr runs one step on start.

- **Tag 0013: turns each stored $0 of Social Security into "not entered".** It changes nothing else, and a 0 you type afterwards stays. If the step fails, nothing is changed and Ledgr doesn't start. The container log says why. Restoring a backup made before v0.12.3 does the same.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**The retirement plan**

- **A child listed in People takes no part in the plan.** The plan waited for the child to retire. A retired couple of 67 and 65 with a grandchild of 14 listed read a retirement year of 2077. It now reads 2024, and their success rate goes from 79.8% to 97.1%.
  - A working couple's plan no longer runs to a child's last age. With children of 11 and 8 listed, one couple's success rate goes from 97.3% to 99.3%.
  - A listed parent without a job is left out too, with any Social Security typed for them.
  - If you file as Head of household, any other adult without a job is left out.
- **HSA money is untaxed from the year after its owner turns 65.** Ledgr now assumes it pays medical costs. One couple retired at 68 and 62, with a $30,000 HSA each. Tax over their plan goes from $17,465 to $10,754, and their success rate from 41.8% to 43.0%.
  - With a Bracket Ceiling, that money is now spent before brokerage money whose gain is taxed.
  - Before then, an HSA is still spent last, taxed as income, with a 20% penalty.
- **With "Maximize QCD" gone, the plan keeps the money it gave away.** A retired couple with a $700,000 IRA, spending $80,000 a year, ran out in 2031. Their money now lasts.
- **With no filing status set, the plan shows no figures until you choose one.** It taxed everyone as Single. A retired couple spending $85,000 read $5,106 of tax in 2026. Once they choose Married filing jointly, they read $591.
- **A married couple with a child listed is always counted as a couple.** Before, you had to pick each spouse in Settings.
  - A couple, both 66, spending $60,000 paid $3,227 of tax in 2026, and now pays $1,389. Both now get the extra deductions from 65.
  - A spouse with a small benefit of their own read $700 a month of Social Security, and now reads $1,025.

**Taxes and pay**

- **The child tax credit is counted once you type the birth years.** A couple on $95,000 and $70,000 with two children read $16,616 of federal tax for 2026. They now read $12,216.
- **Take-home pay counts your W-4's Step 3.** With $4,400 typed there, one paycheck goes from $2,700.01 to $2,869.24.
- **Two people with pay who aren't married get no tax figure.** On $95,000 and $70,000 they read $28,334, but their two returns come to $18,640. Taxes, the Dashboard and the chat now say "Not covered". The Projection keeps its figures, with a note that they can be badly wrong.
  - The same goes for a married couple who list a third adult with pay.

**Contributions**

- **A married couple with a child listed shares one family HSA limit.** It read $17,500 for 2026, and now reads $8,750.
- **A spouse without pay can use the other's pay for an IRA** when a child is listed too. With $10,000 of pay and $7,500 already in the first IRA, the second read $0 of room. It now reads $2,500.

**Relocation**

- **The FI target leaves out loan payments, because loans end.** Take a move to a place that costs $4,000 a month. The $300,000 house has a mortgage and $400 a month of upkeep. The target read $1,751,676 and now reads $1,320,000. The upkeep still counts in the target, and the payments still count in whether your money lasts.
- **Every amount is in today's dollars.** One couple's balance at retirement read $3,784,555, and now reads $2,105,765. It is the same money, and the table beside it already read that way.

**Performance and the Financial Checkup**

- **A year's unrealized gain leaves out accounts with no cost basis.** Take two brokerages of $5,000 each, with $4,000 paid entered for only one. The year read a $6,000 gain, and now reads $1,000.
- **An account you add partway through a year can start at the right amount.** You choose with "+ Add account" or in Update Performance.
  - Take an account you already had, first entered at $40,000. It ends the year at $52,000, after $9,000 of deposits. Its gain read $43,000, and reads $3,000 once you say you had it before.
  - In your first year with Ledgr, a $5,000 deposit into an account you opened later read as a $5,000 loss. It reads $0 once you say you opened it that year.
- **The Financial Checkup no longer counts debt steps as done when no debts were entered.** One household read 3 of 6, and now reads 2 of 6. List your debts on Liabilities, or type 0 for other debts on Net Worth.

### Added

- **"+ Add account" on New Snapshot.** A new install can now enter its first balance there. It asks whether you had the account before this year, so an old account isn't counted as a gain.
- **"Children's birth years" on Taxes,** and "Credits a year (Step 3)" under Withholding on Paycheck and Profiles.
- **A "Social Security not entered" note** beside the plan's answers, in the report, in Compare Plans and in the chat.
- **Notes on what Ledgr doesn't cover, beside the number.** They cover state income tax, employer match lost by reaching the 401(k) limit early, and catch-up money that must be Roth.
- **A link on most empty pages** to the place where you enter what is missing.

### Changed

- **First-time setup is new.** It asks for your household, pay, savings accounts, Retirement budget and Social Security, and then shows whether your money lasts. It now needs a filing status.
- **Missing money shows a dash, not $0.** Examples are cash, other debts, adjusted gross income, cost basis and Roth basis. A 0 you typed for a closed year's adjusted gross income or for a cost basis shows a dash too.
- **A new brokerage account asks for its category,** Retirement or Portfolio. It used to be Portfolio, which the plan never spends. Accounts you already have keep theirs.
- **Relocation shows three effects of a move:** on the FI target, on the FI year, and on whether your money lasts.
- **Relocation refuses three things:**
  - a move after retirement, while someone still works;
  - a purchase dated before the planned move;
  - a purchase loan with no term.
- **Two retired partners who aren't married get a note under the Projection.** It puts both incomes on one tax return, so its figures can be badly wrong.
- **Some names are plainer:**
  - RMD is now "required withdrawal", IRMAA is "Medicare surcharge", and MAGI is "income for this limit".
  - "Portfolio Survival" is now "Investment Survival". "Portfolio" now means only the page, its snapshots, the permission and the account category.
  - "Volatility" is now "swing", and "Confidence Band" is "Range of outcomes".
- **The list of what the plan doesn't include is shorter and more complete.**

### Removed

- **"Maximize QCD",** under Retirement Profile. Count your giving in the Retirement budget.
- **"ACA cliff warning" and "Household Size",** under Healthcare, and the poverty-level table in Settings. Put the premium you expect to pay before 65 in the Retirement budget.
- **The Spouse column in Settings → People.** Ledgr finds the couple itself.
- **Relocation's cards for monthly change, extra nest egg, money left over, balance at retirement and purchase costs,** and its "Today's $" switch.
- **The Authentik page in first-time setup.** Its instructions are in Settings, under Access Control.

### Fixed

- **A failed save in first-time setup no longer adds people twice** when you try again. The same goes for adding a contribution account.
- **A planned transaction in the past can be edited** on Savings, so you can give it a new date.
- **A budget line linked to a hidden category in YNAB or Actual reads "Hidden",** not "Orphaned".
- **Pulling from your budget app leaves out lines linked to a contribution.** It counted them as updated when they weren't.
- **Switching Contribution Profile always shows its warning first.** A quick click could skip it.
- **After you edit an amount with the keyboard, the focus stays on it.**

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `people.setSpouse`, `settings.completeOnboarding` and the `settings.fplByHousehold` procedures are removed. `settings.saveSetup` saves first-time setup in one call.
- `retirementSettings.upsert` ignores `qcdMaximize`, `enableAcaAwareness` and `householdSize`.
- `contribution.accounts.create`, `netWorth.portfolioSnapshots.createAccount` and `netWorth.portfolioSnapshots.create` refuse a new brokerage row with no `parentCategory`, unless it links to an account that has one. `portfolioSnapshots.create` also accepts a row the snapshot before it lists.
- `netWorth.portfolioSnapshots.create` takes `newAccount` and `openedThatYear` on a row. Both need the Performance permission. `netWorth.portfolioSnapshots.getYearStartQuestion` is new.
- `paycheck.computeSummary`: `returnNotCovered`, `thirdAdultLeftOut` and `childBirthYears` are new. `householdTax` is null when `returnNotCovered` is set. Its `federalTax` is after the new `childTaxCredit`, and `taxBeforeCredits` is before it.
- Salary Profile entries take an optional `w4CreditsPerYear`. The setting `child_birth_years` holds a list of years.
- The projection procedures can answer `notConfigured: "no_filing_status"`, and `filingStatus` in their settings can be null.
- The projection's years no longer have `qcdAmount`, `acaStatus`, `acaMagiHeadroom` or `acaSubsidyPreserved`. Its distribution tax rates no longer have `hsa`.
- `projection.computeRelocationFiProjection`: every amount is in today's dollars, and `fiTargetAdded` is new. `recommendedPortfolioToRelocate` is null when no move works. It answers `refused` for a comparison Ledgr doesn't cover.
  - It no longer returns `currentBalanceAtRetirement`, `relocationBalanceAtRetirement`, `purchaseHit`, `purchaseMonthlyCost`, `planStart` or `annualInflation`.
- `projection.computeRelocationAnalysis` no longer returns `result`. `projection.relocationScenarios.save` refuses the three kinds of comparison above.
- Relocation's `yearAdjustments` ignore `profileId` and `budgetColumn`. Send `budget: { profileId, column }`.
- Net worth history and summary add `cashEntered` and `manualEntered`, and `combinedAgi` can be null.
- `sync.getPreview` adds the match status `hidden`.

---

## [0.12.2] - 2026-12-28

v0.12.2 fixes answers that went wrong where two right steps didn't fit together. The plan now follows each job's dates, lets pay keep up with inflation, and draws savings in any year pay falls short. Each person has one Social Security amount. Money that is locked until 59½ is spent last, with its penalty shown. **Your plan's figures will probably change.** It upgrades from v0.12.1, v0.12.0, v0.11.4 or v0.11.3.

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **Coming from an older version?** Read the Upgrading notes of each version in between too. If you run something older than v0.11.3, start v0.11.3 once first.

**After you upgrade:**

1. **Check each person's Social Security amount on Retirement.** It is now the monthly benefit at full retirement age, from your statement at ssa.gov. Ledgr converted the old "Benefit" as the check you expect from your start age. If you had typed the statement's full-age amount there, type it again.
   - If a spouse's amount already held a spousal benefit, type only the benefit from that person's own work. Ledgr adds the spouse's part itself.
2. **Check your jobs' first and last days.** The plan now pays each job between them, second jobs included. A job with no last day stops at the retirement age.
3. **Check Pre-Retirement Raise.** Left blank, pay now follows inflation. Type 0% if you really expect no raises.
4. **Check years you closed after a job change.** Ledgr recorded the last job's full-year pay. Compare Gross income on Historical with your W-2s, and type over it if it is wrong.
5. **The first projection and Simulation take longer,** because Ledgr calculates them again.

**What the database step does.** Coming from v0.12.1, Ledgr runs one step on start.

- **Tag 0012: keeps one Social Security amount for each person.** It converts a stored "Benefit" to the amount at full retirement age that pays the same from the same start age, to within a few cents a year. An amount already stored for full retirement age is kept. If the step fails, nothing is changed and Ledgr doesn't start. The container log says why.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**Pay and saving in the plan**

- **With no raise typed, pay follows inflation.** It stayed flat for life while prices rose. A single person of 28 on $65,000 read $656,317 at retirement, in today's dollars, and now reads $790,324. Their success rate goes from 95.2% to 98.2%. A raise you typed, 0% included, stays as typed.
- **The plan pays every job between its first and last day.** It read one job for each person. Take a couple of 58 and 56, where one changes jobs in July. Their pay from the second year read $60,000 and now reads $206,000. Their success rate goes from 38.4% to 61.4%.
- **A working year that pay doesn't cover now draws savings.** Ledgr said nothing about the shortfall. Take a couple where one has retired and the other earns $60,000. They were $46,610 short in 2026, and the plan showed $0 drawn.
  - In such a year, IRA and other saving you pay from the bank stops first. Saving taken from your paycheck goes on.
  - If you typed a 0% raise, pay can fall behind your budget later in the plan. Those years now draw savings too, so your success rate can drop.
- **Each employer match stays with the contribution that earns it.** Two people with a 401(k) shared one pool. One earned $3,800 and read $0, while the other read $6,600 and had earned $2,800. The household's total doesn't change.
- **A flat employer amount goes on when you put in nothing yourself.** If your spouse had a match, it stopped after the plan's first year. One couple's employer money from 2027 read $2,800 a year, and now reads $4,600.
- **A stock plan's discount no longer counts on ordinary brokerage money at the same job.** With $10,000 a year in a 15% plan and $5,000 in a brokerage, it read $2,647.06. It now reads $1,764.71.

**Retirement income and spending**

- **Social Security follows your start age.** The "Benefit" was paid as typed at any age. $3,000 a month at full retirement age, started at 62, read $36,000 a year and now reads $25,200.
- **A spouse with little or no benefit of their own gets up to half of the other's.** With $3,000 a month for one and none for the other, both starting at 67, the spouse read $0. They now read $18,000 a year.
- **Money locked until 59½ is spent last, with its 10% penalty shown.** Before, the plan could leave spending unpaid instead. A person retired at 49 with all their money locked read 0% success. They now read 100%, with $3,994 of penalty in the first year.
  - An HSA can now pay for living costs before 65, with its 20% penalty. It sat locked while the plan ran out of money.
  - Retirement money opens in the year its owner turns 60. Converted Roth money counts as locked until then.
- **A mortgage payment linked to a budget line stays flat until it is paid off.** It rose with inflation. A retired couple with $2,000 a month for 12 more years ended with $1,882,711, and now ends with $2,061,679.

**Relocation**

- **A move isn't safe if it makes you draw locked retirement money.** That covers a large purchase, and living costs after the move. Say someone of 26 on $58,000 moves to a place that costs more than their take-home pay. The earliest safe year read 2026 and now reads 2049.
- **The balance after a move now includes a purchase paid from locked money.** It was left unpaid, so the balance read too high.

**Taxes and pay**

- **A Traditional IRA contribution is deducted when the law allows it.** Ledgr took no deduction. A married couple with one earner on $110,000 and $7,500 in the other spouse's IRA read $7,520 of federal tax. They now read $6,620.
  - With a plan at work, the deduction shrinks as income rises. Someone single on $95,000 with 10% in a 401(k) deducts $4,130 of $7,500 in 2026, and pays $908.60 less.
- **Paydays follow "A known payday".** Someone paid on the 15th and the last day read 12 checks by June 20, and now reads 11. Year-to-date pay and the next pay date follow.
- **Salary Profile's household income leaves out a job that has ended.** One couple read $195,000 after one of them stopped work, and now reads $90,000.

**This year's income**

- **A year with a job change counts both jobs.** $120,000 until June and $140,000 from July read $140,000, and now reads $130,000. Two jobs at once are added together. Historical, Net Worth, Milestones, Compare Years, the chat and the Close year window follow.
  - If your first job this year isn't in Ledgr, this year reads only the months you entered. Add the earlier job, or type the year's salary on Historical.
- **In January, Net Worth's yearly comparison no longer counts last year's paychecks.** On January 10, one 401(k) row read $11,538.46 behind, and now reads $461.54 behind.

**The Dashboard, Contributions and Net Worth**

- **The Dashboard's savings target uses the household's average age,** as Benchmarks does. For a couple of 42 and 40 on $110,000 it read $407,000, and now reads $368,500.
- **With no Performance record, what is in so far is counted to today.** On March 7, one couple's first 401(k) read the whole year's $24,000. It now reads $4,339.73.
- **The year-end estimate counts yearly amounts that aren't in yet.** An IRA with $271.23 in, of $1,500 planned, read $271.23. It now reads $1,500.
- **Contributions' Year-end counts the checks paid since Performance was last updated.** This moves for people without the Portfolio permission, and for accounts marked inactive on Performance. One read $4,230.77, and now reads $5,000.
- **A household with no pay gets no accumulator or Wealth Score.** A retired couple with $1,290,000 read "Under Accumulator". They now see a dash.
- **Portfolio's Quick Look no longer counts deposits as gains.** With $34,900 put in and a flat market, this year's gain read $34,900. It now reads $0.
- **A new account joins Performance at its next snapshot.** An account opened after your first closed year was left out of Performance, and of the next close.

**Mortgages**

- **Months left, payoff date and interest start from your lender's balance,** if you link one. A loan the lender put at $300,000 and the schedule at $317,637 read 324 months left. It now reads 283.
  - The refinance comparison follows. In that case it read $22,473 saved, and now reads $45,075 more in cost.

### Added

- **Performance starts by itself.** Save a snapshot on Portfolio, and this year appears with its Update and Close buttons. Before, a new install had no way to start it.
- **Taxes shows a "Traditional IRA deduction" line,** and Reference Data shows the income ranges for 2025 to 2027.
- **A job with no last day gets a note under the Projection,** asking for the day.
- **A "Follow inflation" button clears a typed raise.**

### Changed

- **Performance shows "—", not $0, for a year nobody has typed into.**
- **The Projection's tooltips name the owner of each account,** and list Roth and Traditional money apart.
- **The plan's "doesn't include" list now names** Roth conversion ladders, 72(t) payments and the five-year clocks.
- **"Pay doesn't cover spending" replaces "A paycheck is gone",** and "Start of year" and "End of year" replace BoY and EoY.
- **Many tips and instructions are corrected,** on Retirement, Savings, Benchmarks and Settings.

### Removed

- **"Withdraw what pay doesn't cover",** under Retirement Profile → Timeline. Every year now follows one rule.
- **"Allow early-withdrawal penalty on this account",** on Contributions. The plan always spends open money first.
- **"Latest conversion year",** on Tax Buckets and Performance. Nothing in the plan needs it now.
- **The "Historical (already paid)" tick on extra mortgage payments.**
- **Eight Quick Look figures that counted deposits,** such as the 52-week change, best month and volatility.

### Fixed

- **Pages no longer ask for data you may not see.** Without the Portfolio permission, Portfolio, Net Worth, the Dashboard and other pages made calls that failed.
- **18 packages are updated.**

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `retirementSettings.upsert` and `retirementProfilePeople.upsertPerson` no longer take `socialSecurityMonthly`. `socialSecurityPia` is the one amount. `projection.computeProjection` adds `socialSecurityMonthlyAtStart` for each person.
- `performance.performanceAccounts.create` and `update` ignore `allowPenalizedWithdrawals`.
- The projection's settings and answers no longer have `avoidPenalizedWithdrawals`, `penaltyAvoidedShortfall` or `penaltyLockedStillExcluded`.
- `projection.computeRelocationFiProjection`: `blended.problem` replaces `blended.succeeds`. It is null when the move works, and otherwise says why not.
- `performance.createAccount` is removed. Saving a snapshot makes the record.
- `performance.computeSummary`: its yearly rows gain `nothingTyped`. Its lifetime `gains`, `contributions`, `match`, `fees` and `distributions` can be null.
- `projection.readings.getPerformance`: each year's money in and out, fees and gain are in `flows`, null when nobody typed into the year.
- `latestConversionYear` is no longer returned by `performance.computeSummary`, `projection.readings.getTaxBuckets` or `investments.listBasisSuggestions`. `taxBuckets.updateRothBasis` and `batchUpdateRothBasis` ignore it.
- `netWorth.computeDetailedHistory`: `ytdRatio` is null, not 0, for the year in progress when no job has pay.
- `contribution.computeSummary` no longer returns `ytdDataStale` on its account types.

---

## [0.12.1] - 2026-12-28

v0.12.1 is a small release that corrects figures. The plan now handles Medicare, the senior deduction and ESPP shares better, and asks for a Retirement budget before it gives a verdict. Relocation describes one move throughout. Contributions counts a 27th payday, after-tax 401(k) money and what an ESPP discount is really worth. "→ Fund" keeps a budget item's amount. **It upgrades from v0.12.0, v0.11.4 or v0.11.3.**

### Upgrading

**Before you upgrade:**

1. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.
2. **Coming from v0.11.3 or v0.11.4?** Read v0.12.0's Upgrading notes too. If you run something older, start v0.11.3 once first.

**After you upgrade:**

1. **If you have an ESPP, check its Cost Basis on Performance.** It must be the discounted price you paid. If you entered market value, Ledgr now adds the discount a second time, and tax reads too low.
2. **Check your ESPP's discount percent too.** Type the plan's own discount: 15 for 15%. If you typed 17.65 to get the right dollars, change it to 15.
3. **The first projection and Simulation take longer,** because Ledgr calculates them again.

**What the database step does.** Coming from v0.12.0, Ledgr runs one step on start.

- **Tag 0011: adds two empty columns to jobs,** for after-tax 401(k) money and its year. No stored amount changes. If it fails, nothing is changed and Ledgr doesn't start. The container log says why.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left. v0.12.0 refuses to start on an upgraded database.

### Changed figures

In each entry the new figure is the right one. All the households are made up.

**The retirement plan**

- **With no Retirement budget, the plan asks for one and gives no verdict.** It planned on spending $0 and read "on track". A single person of 28 on $65,000 with $42,000 saved read 100% success and $26.9 million at 95. They now read "Set a Retirement budget first". You can type the amount without a Budget profile, and a typed $0 counts as your answer. Until then, an FI target set to the Retirement budget uses today's Budget.
- **Someone 65 or older gets the senior deduction in the plan's first year, through 2028.** Ledgr took none that year. A single person of 70 with $30,000 of Social Security who spends $70,000 paid $6,575.64 of tax, and now pays $5,356.82. Later balances and success rates can rise a little.
- **In the year you turn 65, the Medicare surcharge (IRMAA) starts in your birthday month.** It covered every retired month of that year. Someone retired and single on $300,000, turning 65 in June, paid $6,355.20 and now pays $3,707.20.
- **The marketplace-insurance (ACA) warning now follows the same months.** Retiring before 65 can now warn about the months before Medicare in the year you turn 65. A year you work through December no longer warns.
- **A Roth conversion's Medicare note gives only the surcharge the conversion added.** On a couple's $5,000 conversion it read $2,884.80 a person, and now reads $1,736.40. The other $1,148.40 was owed anyway.
- **RMD Smoothing sizes Roth conversions better.** It now counts Social Security that starts later, spending that grows, and this year's growth. This matters only if you turned it on.
  - Take a single person of 65 with $2,500,000 in Traditional accounts, spending $90,000. The first conversion goes from $56,540 to $147,853, and lifetime tax from $430,274 to $409,579.
  - Larger early conversions can empty a brokerage account sooner. With RMD-Based spending, the same person now converts nothing, and lifetime tax rises from $1,283,820 to $1,288,026.
  - In the Simulation, each run now expects a typical return. It used to size conversions as if it knew its own future.
- **A planned brokerage withdrawal in a retirement year is now taken out.** A $10,000 withdrawal stayed in the balance, and now leaves it. The tax on its gain is shown but not paid. If the brokerage is short, the page says so.
- **After you retire, an IRA contribution stops at that year's pay.** With no pay, $10,000 a year set for an IRA read $7,000 to the IRA and $3,000 to brokerage. It now reads $0 and $10,000. No balance changes.
- **The first-year withdrawal rate now shows if you are already retired.** It was blank. $50,000 a year from $1,000,000, with no Social Security yet, now reads 5.0%.
- **ESPP shares you hold count their gain from market value at purchase,** because the discount is taxed as pay. Shares that cost $8,500 at a 15% discount, now worth $12,000, showed a $3,500 gain. They now show $2,000. This needs your purchases on Performance. The tax on the discount itself isn't counted.
- **An ESPP purchase the plan skips no longer adds its discount.** In a year when one of you has stopped work, a skipped $10,000 purchase still added its discount. It now adds $0.
- **In a year you set to save nothing, employer money that doesn't depend on your saving stays.** Say one employer pays $2,400 regardless and the other matches $1,200. The plan kept $1,800, and now keeps $2,400.

**Relocation**

- **With no Planned Move Year, the whole page now follows the earliest move that works.** The table, "Retire (reloc)", Portfolio Hit and "Portfolio at Retirement" showed a move now. In one case that last card goes from $4,030,865 to $4,260,522, because the 2030 move skips a house dated 2029.
- **The FI target leaves out a purchase the move skips.** So do Additional Nest Egg Needed and the purchase cost cards. With a $4,000 monthly budget and that $300,000 house, the target goes from $1,751,676 to $1,200,000. One household's "Retire (reloc)" goes from 2042 to 2036.
- **With "Today's $" on, monthly expenses are in today's dollars too.** At 3% inflation, a $4,000 budget read $5,375.67 in the 2036 row, and now reads $4,000.
- **A joint Retirement account with no job now counts.** Its $250 a month was missing, and now adds $3,000 a year to each side's contributions. Its employer match counts too.

**Contributions and pay**

- **An ESPP's discount now counts what it is worth.** It was worked out as a match: 15% of what you put in. A 15% discount means you pay 85% of the price, so $10,000 a year adds $1,764.71, not $1,500.
  - Ledgr uses the discount saved on the account, or in your Contribution profile.
  - A contribution added with "+ Add Contribution" under an ESPP account now counts as an ESPP too, including ones you already saved.
  - A discount typed as dollars a year adds the same as before. The small percent beside it is now the discount off the share price: $1,500 on $10,000 reads 13%, not 15%.
- **A 27th or 53rd payday counts for contributions with no IRS limit,** such as an ESPP or payroll brokerage. $300 a check read $7,800 for the year, and now reads $8,100. Employer money, the Projection and the Dashboard's year-end follow. A 401(k) still counts 26 checks.
- **Paycheck's Bonus panel now matches the pay schedule.** It left out Social Security tax that a bonus early in the year does pay. For someone on $200,000 with a $30,000 March bonus, take-home from the bonus read $22,823.70. It now reads $21,105.00.
- **The mega backdoor Roth room is now worked out for each employer.** Two jobs shared one room of $35,500. With $20,000 of after-tax money entered at the first, they now read $27,500 and $28,000.
- **That room also stops at the pay you have left.** At 55, with all $30,000 of pay deferred, it read $5,500 and now reads $0.
- **With no current job, a Salary Profile shows your next job to start,** as Paycheck does. With a $70,000 job in October and a $90,000 job in February, your row and the household total read $90,000. They now read $70,000.

**Budget and debts**

- **"→ Fund" keeps the budget item's monthly amount.** A $200 a month item became a fund at $0, so the budget read $2,400 a year too low. The fund now gets $200.
  - If another Budget profile has the same item, it is removed there too, and the fund gets that profile's own amount. It stays there if it is linked to a contribution, a loan or another category in your budget app.
  - The question first names each profile and what happens in it. If your Retirement budget loses the item, it also says by how much a year, because a fund isn't counted as retirement spending.
- **What-If opens on the budget column you picked.** It always opened on the first. With columns of $4,000 and $2,800, the second picked and $5,000 of take-home, it read $1,000 left over. It now reads $2,200.
- **A debt at $0 counts as paid off, even with no payoff date.** A car loan paid down to $0 stayed in the open list. It now reads "1 paid off", and Milestones says "No car loan". Net worth doesn't change.

**The Dashboard and Milestones**

- **"Projected by now" works in late December.** From December 16 it left out the year's growth and saving. $100,000 growing 10% with $12,000 a year added read $100,000 on December 31, and now reads $122,586. It is also right near a used-up limit and in the year you retire. Benchmarks' plan return and Recommendations' retirement values no longer count this year's return as 0% then.
- **"Saved so far this year" estimates the year-end better:**
  - An account marked inactive on Performance now counts pay since the last update. One year-end read $3,692.31, and now reads $4,653.85.
  - A job that has ended adds nothing more. $500 a month still set on a job that ended in June read $3,500 at year-end, and now reads the $3,000 that went in. Contributions agrees.
  - Money on its way starts with a new job's first day and stops with an old job's last check. Two checks from a job begun in November read $0, and now read $692.31. Contributions follows for accounts with a feed.
- **A target your plan meets this December says this year,** on Milestones and wherever the FI year shows. With $985,000 now and $1,040,000 expected in December, a $1,000,000 target read 2027. It now reads 2026.
- **"Investments save harder than you" counts employer money once in past years.** If $30,000 went in, $5,000 of it from the employer, it read $35,000. It now reads $30,000, so the milestone can come earlier.
- **From December 16, the Retirement table shows "---" for this year's savings rate.** It read 0.0%, though no pay was left to save from.
- **Tips in the Retirement and Brokerage tables no longer guess a yearly amount from part of a year.** They show what the year adds. Brokerage's return reads "3.4% return (7.0% annual)", not "3%".

**Net Worth, cash and snapshots**

- **Comparing Net Worth on a past date no longer counts moved money twice,** if you link YNAB or Actual Budget. Linked balances now come from the snapshot's day, not the last year-end. After $20,000 moved from cash to investments, June read $270,000 and now reads $250,000. If cash or a debt isn't known that day, the year-end is used as before. The card says which day it used.
- **"Invest idle cash" looks at your whole portfolio.** With a 10% cash target, $10,000 in one account and $90,000 of stocks in another, it said to invest $9,000. It now says nothing. Funds Ledgr doesn't know count in the total. An HSA's cash isn't counted as cash.
- **A New Snapshot dated before today keeps the balances you type.** With $10,000 typed for yesterday and $15,000 in the budget app today, it saved $15,000. It now saves $10,000, and sends nothing to the budget app.
- **An old link that pulls from your budget app no longer counts a balance twice.** One $28,500 balance linked to two accounts showed $28,500 on each. Brokerage now shows $25,000 and $3,500. If a link is unclear, your snapshot's balance stays. New links aren't affected.

**The chat**

- **Months to a savings goal now match the Dashboard.** A goal $2,000 short at $500 a month, with $600 of spending planned, read 4 months. It now reads 6. The chat also gives the goal's status.

### Added

- **After-tax money already in a 401(k) or 403(b), on Contributions.** An admin enters it for each employer, once a year. It lowers the mega backdoor Roth room there and on Milestones: with $10,000 in, $32,500 left reads $22,500. It doesn't count in the savings rate or the Projection.
- **Taxes says when your paychecks will withhold too little,** if the gap is $1,000 or more. A couple who each earn $120,000 and didn't tick the W-4's Step 2(c) would read about $15,060 short. It leaves out tax credits.
- **The "Rule of 55 eligible" switch now shows for a one-person household,** under Retirement Profile → Timeline. It starts on, as Ledgr already assumed.
- **After a snapshot save or resync, a message names what your budget app didn't get,** with the amount.
- **Retirement and Tax Buckets name an account whose saved balance has another type,** and say what isn't counted.
- **Paycheck and Contributions say when a contribution isn't held to its IRS limit because the tax data lacks it.** Recommendations links to where to add it. The tax years Ledgr ships are complete.

### Changed

- **You can't delete a Contribution or Salary Profile that "Changes by year" uses.** The message names the years and people. Before, those years lost their profile without a word.
- **An ESPP's fields now say "Discount",** not "Match", and a discount of 100% or more is refused.
- **Coast FIRE shows a failing success rate from 70% to under 75% in red,** like every other Simulation rate. It was amber.
- **Many tips and labels now say what Ledgr really does.** They cover the success rate, the FI rate, Money Guy's rates, wash sales and whose age is shown. Relocation names years, not ages.
- **The plan's "doesn't include" list is corrected.** It now says that after the first year, the senior deduction still follows the year before's income. So tax can read high the year after you stop work. It also says that no Traditional IRA deduction is taken.
- **Cost Basis help says what to enter for an ESPP:** the discounted price you paid.
- **For contributors:** the project's rules, design notes and commit checks are shorter. This file now starts at v0.11.3.

### Fixed

- **The chat no longer calls a budget line "over" by eye.** It compares two years with what your budget app budgeted. Groceries at $600 a month with $6,480 spent are $720 under, and it could say over.
- **The chat says whether an amount is a month, a year or a paycheck.**
- **When the chat fails, it says why,** and tells an admin what to check.

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `projection.computeRelocationFiProjection`: with no `moveYear`, `blended` now holds the earliest move's path. It is null only when no move works. `relocationFiTarget` leaves out a purchase that move skips. `purchaseMonthlyCost` and `retirementYear` are new.
- With no Retirement budget, `projection.computeProjection` returns `result: null` with `notConfigured: "no_retirement_budget"`.
- `savings.convertBudgetItemToGoal` no longer takes `monthlyContribution`. It uses the item's own amount, and it also removes the same item from your other Budget profiles.
- `savings.computeItemToFund` is new. It says what that would do: `others`, one line for each other profile with the item, and `retirementLoss`, what the Retirement budget loses a year.
- `savings.computeSummary` no longer returns `monthsToTarget` on its goals. `projection.readings.getEmergencyFund` gives each goal's months and `status`.
- `projection.readings.getYearCompareSpending` no longer takes `withBudget`. It always sends the budget.
- `contribution.computeSummary` can return `null` for a `limit` the tax data lacks. It also adds `afterTaxPlans`, saved by the new `jobs.setAfterTaxContribution`.
- `contribution.accounts.create`, `contribution.accounts.update` and the Contribution profile saves refuse an ESPP discount of 100% or more. `contribution.accounts.list` returns the `subType` a contribution counts by.

## [0.12.0] - 2026-12-27

> Rollup of everything since v0.11.0. For patch-level detail, see the v0.11.x entries below.

v0.11.1 to v0.11.4 corrected taxes, the retirement plan, loans, contributions and the Simulation. Each Retirement Profile got its own investment mix, returns and FI target. An optional chat arrived, and one window now closes a year.

v0.12.0 compares any two recorded years, and keeps the plan and pay of each year you close. The chat can run a plan what-if. Withdrawal strategies and Roth conversions are now ranked by the after-tax value they leave. International stocks have a longer history, and contribution limits grow with your plan's inflation. Success rates and other figures move. **It upgrades from v0.11.3 or v0.11.4.** Read Upgrading, just below, before you update.

### Upgrading

**Before you upgrade:**

1. **If you run a version older than v0.11.3, start v0.11.3 once first.** Coming from v0.11.3, also read v0.11.4's Upgrading notes, including the one about Authentik groups.
2. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it.

**After you upgrade:**

1. **Check your success rates.** International stocks and contribution limits change many retirement figures (Changed figures).
2. **The first projection and Simulation take longer,** because Ledgr calculates them again.
3. **If you use SEC fund facts, Ledgr reads your funds' filings again once.** Until it finishes, it lists no stand-in funds to confirm.
4. **If your Auto Schedule is Custom, it now runs on its own line.** It ran daily before. You no longer need your own cron job to make versions.
5. **If Ledgr pushes a shared account to your budget app, check the app after the next push.** Where each part was linked, Ledgr sent the full balance for each. The next push corrects it.

**What each step does.** On start, Ledgr runs tags 0009 and 0010, and from v0.11.3 also 0001 to 0008. If one fails, nothing is changed.

- **Tag 0009: international stocks take a longer history.** A class or correlation still at Ledgr's earlier market-history figure takes the new one. Your own figures stay. If the new correlations contradict your own values, the correlations keep their old values. Restoring an older backup does the same.
- **Tag 0010: adds a place to keep each closed year's plan and pay.** It starts empty, so years you have already closed have none. No figure changes.

**To go back:** stop Ledgr, restore the dump or copy you made, then start your old version. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left. Never run the old version on the upgraded database.

### Security

- **Every page now allows only Ledgr's own scripts.** Each page load gets a one-time code, and an inline script without it does not run.
- **A signed-out visit to a look-alike of an API or file address now goes to sign-in.** Only the real ones skip it.

### Changed figures

**Returns and contribution limits**

- **International stocks reach back to 1975 in market history.** They grew 2.4% a year above inflation, and now 4.3%. Volatility goes from 17.6% to 20.4%, and TIPS and some correlations move too. Spending $40,000 a year from $1,000,000 on Balanced, success goes from 89.5% to 91.5%. The median end balance goes from $628,096 to $773,061 in today's dollars.
- **IRS limits now grow at your plan's inflation, unless you set a rate.** They grew 2% a year. At 3% inflation, the 2028 401(k) limit reads $26,265, not $26,010. A rate you set still wins.
- **A joint HSA, IRA or 401(k) now holds one owner's limit, not the couple's.** For 2026, a joint family HSA with both spouses 55 reads $9,750. v0.11.4 said it read $10,750. This touches only old or restored accounts with no owner.
- **In later years, the Projection stops a job's 401(k) or 403(b) at that job's pay.** It also stops at the yearly total for employee and employer money. A $24,500 contribution on $12,000 of pay now puts in $12,000. In a one-person household, an IRA stops at that person's pay too. Two jobs at one employer still get two yearly totals.
- **Pre-tax 401(k) and payroll HSA money over a limit now reaches brokerage less its federal income tax.** $10,000 over at 30% invests $7,000. Roth and IRA money doesn't move.

**Strategies and Roth conversions**

- **Withdrawal strategies are ranked by the after-tax value they leave,** in today's dollars. They were ranked by lifetime tax, which ignored the money left. A plan paying $10,000 of tax now beat one paying $12,000 a year later, though the second left $400 more.
- **Roth conversion choices are ranked the same way.** Converting $100,000 at 22% now or in 20 years left the same wealth, yet scored as a $63,133 saving. The recommended Bracket Ceiling can change.
- **With Roth conversions off, RMD smoothing stays under its own limit.** A higher saved rate or Bracket Ceiling could lift it. In one case it converted $120,000, and now converts $83,000.

**The retirement plan**

- **After a switch in "Changes by year", each job counts only its part of each year.** A job that started or ended later counted whole years, so plans could look too good.
- **In the year you retire, shared limits hold each person's part.** Two spouses on a family HSA could read $4,250 where their parts, $6,000, fit the limit.
- **From today, a contribution into a closed account counts as $0.** It still counted. What a current job already paid into it this year no longer counts toward the limit. What a job that ended earlier paid in still counts. Contributions and Paycheck name each closed account.
- **In a two-person household, each person's money stays in their own brokerage.** Reinvested RMD money and spare Social Security go there, and a conversion's tax is paid from there. The tax can differ with each account's cost basis.
- **Tools → Relocation follows your planned move year.** It described a different move. With a $300,000 house dated 2029 and a 2028 move, it showed no cost for the house. It now counts the $60,000 down payment.
- **Relocation's "Retire" years now come from your plan's projection.** A simple estimate could mark 2047, when the plan held $1,437,632 against a $2,173,623 target.
- **The Dashboard's early-retirement bridge is in today's dollars.** It showed future dollars beside a nest egg in today's. One year's spare amount reads $487,000, not $654,000.

**Pay, contributions and Net Worth**

- **Cash other pay now counts in Total compensation and the savings rate.** With $500 a check on $78,000 and $15,620 saved, the rate reads 17.2%, not 20.0%.
- **Total compensation and Net Worth count all 27 or 53 paydays.** A $78,000 job counts $81,000 in a 27-payday year, unless it divides its salary by paydays.
- **Net Worth's gross income this year counts cash other pay and every payday.** The Wealth Score and AAW Score can move with it.
- **Net Worth's contribution rates this year divide by pay so far.** $10,000 saved from a $125,000 job that began July 1 read 16% on September 30, not 32%. A bonus not yet paid no longer counts, and the year-to-date view matches.
- **Year to date counts a bonus once it is paid.** It spread the bonus over every check.
- **A job that works only part of the year takes FICA on its own checks.** A $240,000 job starting July 1 read take-home of $14,718.08 a check, and now reads $14,461.33. The false wage-base warning goes.
- **A part-year job's HSA now lowers FICA over its own checks.** On a $60,000 July start with $300 a check, Social Security reads $291.40, not $297.60.
- **Take-home per check now adds up from the lines shown.** It can move by a cent, from $1,694.21 to $1,694.20, and Budget and the plan follow.
- **2027 withholding follows the final IRS tables.** A Single or Head of Household job with Step 2 checked moves by under $1 a year.
- **If you typed your own withholding tables, line 1g is now the IRS's printed figure.**

**Savings, spending and funds**

- **A goal reads "On track" only if it reaches its target by its date.** Otherwise it reads how much it is short, "Not funded" or "Date past view". The Dashboard's Savings Goals card now uses the same rule.
- **Expenses counts more spending as more.** $200 against $150 read "$50.00 less", and now reads $50 more. A refund larger than the spending reads below zero.
- **A fund made of other funds now shows their mix.** One target-date fund was 45% known, and reads 99.96% known.
- **"Cheaper fund" now needs 90% of the whole fund known to be in one class.** A fund 7% known, all of that cash, read as a cash fund. The "Fund costs" milestone also reads the whole fund.

### Added

- **Compare Years, on Historical.** It puts two years side by side, one card for each subject, and prints as you see it. The year in progress reads "so far", and a year with nothing recorded reads "(no record)".
  - **Net Worth:** what moved it in each year, with the mortgage balance and scheduled interest.
  - **Investments:** each account's year, from start to end, with its return.
  - **Taxes:** gross income, AGI, taxes paid, the effective rate and balances by tax type.
  - **Savings Rate:** what went into investment accounts, divided by gross pay.
  - **Spending and Budget,** from YNAB or Actual Budget: the biggest movers, categories, months and merchants, and budgeted beside spent.
  - **Pay:** salary, bonus and estimated take-home. A closed year shows the take-home saved when you closed it, so years closed before v0.12.0 show none.
  - **Contributions:** what you and employers added, and each person's IRS limit and room left for a past year. HSA limits aren't shown.
  - **Retirement Outlook:** each year's FI target and progress, the milestones reached and the plan's verdict saved at each close.
  - **Looking Ahead to January 1:** this calendar year's IRS limits against next year's. It stays the same when you pick other years. Once you close this year, it adds the starting balances.
- **Closing a year now keeps that day's plan and pay:** the active profiles, the plan's verdict, the target mix, the match and expected take-home. Compare Years shows the verdict and take-home. No page shows the rest yet.
- **The close-year window says when the Simulation hasn't run on the balances and settings you are closing,** with a link to run it. It never blocks the close.
- **The chat answers plan what-ifs,** such as retiring two years sooner or spending $1,000 more a month. It sets your saved plan beside the what-if, at fixed returns.
- **The chat reads more of Ledgr.** That includes the strategy comparison, Projection Health and Tax Buckets at retirement. It also reads peak balance, account balances, spending, Performance and two-year comparisons, including spending by category.
- **The strategy comparison shows each strategy's after-tax value.**
- **Portfolio explains seven terms with a "?" tip,** such as vs. Peak and Volatility.
- **Methodology says which market-history figures sit outside the published range.**

### Changed

- **Buttons now show to the people who can save them.** Edit controls that would be refused are hidden.
  - Budget access can pick the active column. Performance access manages accounts, and Portfolio access manages sub-accounts.
  - Brokerage access can save the annual increase, which now refuses a negative amount.
  - Your view choices stay in your own browser if you aren't an admin.
- **Performance's year table has a "View only — unlock to edit" padlock** above it, and stays unlocked until you lock it.
- **Methodology's validation page shows the cases the tests actually run.**
- **The plan's "doesn't include" list names more,** including brokerage dividend tax, medical HSA use and the first year's senior deduction.
- **Budget's "mode" is now called a "column" everywhere.**
- **Delete and remove questions now name their action,** and open in Ledgr's own window.
- **Help, tips and notes now say what Ledgr does today,** across Budget, Retirement, Profiles, Relocation and Settings.
- **Summary figures on Expenses, Performance, Portfolio and Retirement show whole dollars.**
- **Make active now asks before a profile switch that changes or drops an account's contribution.** A value the new profile doesn't set reads "not set".
- **An account's gain note on Performance now gives both figures:** "Gain entered as $A. Balances and money in and out give $B." In the year in progress, a later snapshot can explain the gap. Then one line under the year says when the gains and balances are from.
- **A push to your budget app now stops when Ledgr can't tell which budget account gets an account's money.** It says how to link it again.

### Improved

- **Phones:** a two-row header, a stacked Budget summary and summary tables in one column. Wide tables keep their first column in place.
- **Touch:** larger tap areas, and a "?" tip opens with one tap.
- **Dark mode and readability:** stronger contrast, one chart style and a clearer Net Worth heading.
- **A consistent look** for buttons, tabs, notes and panels. Tabs and side menus work with the arrow keys.
- **The Basis buttons on Performance** look like the By Account and Rollup choices.

### Removed

- **Help's hand-written page sections.** Several were out of date. "What each page shows" covers every page instead.

### Fixed

- **Tax Buckets shows each locked account's real early-withdrawal penalty.** HSA money read 10%, and now reads 20%.
- **A Custom backup schedule makes versions at its own times.** Ledgr refuses a line it can't read.
- **VPW's end age reads as an age, and your pick saves.**
- **The profile padlock also locks the Retirement tab's profile picks and tax year.**
- **Projection Health's stress test always shows.**
- **Two quick savings-rate switches both stick.**
- **A version list, Raw Data table or relocation analysis that fails to load shows why,** with Retry.
- **Tax Buckets says why it has no amounts,** and no longer shows $0 cards.
- **The Expenses comparison says when your last sync is too old to compare.**
- **Two paycheck deductions with the same name show as two lines on Budget.**
- **On Performance and Paycheck's Bonus section, accounts that differ only by label keep their labels.** The retirement projection's tables don't show them yet.
- **Settings → Integrations shows a renamed, linked account's current name,** and doesn't offer it again. A link saved by name alone is still offered.
- **A push sends each budget account only the parts linked to it.** A $50,000 shared IRA linked as two parts sent $50,000 to each, and now sends $30,000 and $20,000.
- **Privacy mode hides dollar amounts written inside sentences,** such as over-limit messages and the profile-switch question.
- **A page printed from the dark theme now prints in light colors.** It printed pale text on white paper.
- **Saving budget amounts says how many weren't saved, and why.**
- **When a what-if's amount isn't saved, Make real says so.** It keeps the draft, with "Save amount" to try again.
- **The Stochastic Inflation tip no longer tells readers without Scenario access that they set the spread.**
- **Performance → Retirement no longer leaves out a year whose accounts add up to its rows together.** The note gives the true reason for any year still left out.
- **A New Snapshot with a past date starts from the last snapshot on or before that date.** An open account that snapshot lacks starts blank, and isn't saved until you fill it.

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `taxBuckets.computeBreakdown` and `projection.computeTaxBucketsAtRetirement` are gone. `projection.readings.getTaxBuckets` and `projection.readings.getTaxBucketsAtRetirement` replace them, with differently shaped answers.
- `projection.computeWithdrawalStrategyComparison` adds `afterTaxValue` to each strategy, and `baselineLabel` names the best by that value.
- `projection.computeWithdrawalBracketOptimizer` and `projection.computeRothConversionWhatIf` replace `netCost` with `afterTaxValue`. Each year's `cumulativeTaxWith` and `cumulativeTaxWithout` are now `valueWith` and `valueWithout`.
- `projection.computeRelocationAnalysis` no longer takes `contributionOverrides`, or returns `projectionByYear` or `fiAgeDelay`.
- It also no longer returns `fiAge` and `fiYear` under `current` and `relocation`, or `earliestRelocateAge`, `earliestRelocateYear`, `recommendedPortfolioToRelocate` and `totalLargePurchasePortfolioHit`.
- `projection.computeRelocationFiProjection` adds `move`, `currentFiYear`, `relocationFiYear` and `purchaseHit`.
- `sync.computeExpenseComparison` is gone. Use `projection.readings.getExpensesComparison`, with `month`, `quarter` or `ytd`.
- `contribution.computeSummary` no longer returns `groupRates` or `groupRatesExMatch`.
- The annual increase is saved by `brokerage.setContributionIncrease`. The general settings write now refuses it.
- The active column is saved by `budget.setActiveColumn`. The general settings write now refuses it too.
- `version.setSchedule` now refuses a schedule line it can't read.

---

# v0.11

## [0.11.4] - 2026-12-24

v0.11.4 adds one window that closes a year, and keeps last year on Historical until you close it. It also corrects figures on Contributions, Budget, Savings, Relocation, Net Worth, House and Retirement. The Simulation's returns and correlations now come from market history, 1961 to 2026. Your plan's inflation goes on top of each return. Most success rates rise. Each Retirement Profile can pick Vanguard's forecast instead. **It upgrades from v0.11.3 only.** If you run an older version, start v0.11.3 once first. Read Upgrading, just below, before you update.

### Upgrading

**Before you upgrade:**

1. **If you run a version older than v0.11.3, start v0.11.3 once first.** v0.11.4 upgrades from v0.11.3 only. The 49 database steps up to v0.11.3 are now one starting point, tag 0000. On an older database it stops before it changes anything, and the container log says what to do. v0.11.3 can ask for an earlier version first. Follow its message, then come back. You can still restore older backups.
2. **Back up the database itself.** On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it. Don't rely on the backup Ledgr writes on start.
3. **If you sign in through Authentik, check Settings → Access Control.** If several permissions name the same Authentik group, that group now grants all of them. Before, only the last one counted. On installs that share a group this way, the people in it get more access the next time they sign in. Check above all the Version permission, which can restore and import backups.
   - The default group for Contribution Profiles is `ledgr-contribution-profile`. Settings showed another name, `ledgr-contributionProfile`, which granted nothing. If you made that group in Authentik, rename it.

**After you upgrade:**

1. **Check your property tax on the House page.** Look for notes that say "now added together" (tag 0006). If you had typed the same bill once for each mortgage, that year is still doubled. Click the row to correct it.
2. **A saved Simulation runs again once.** The first time you open it takes longer.
3. **If you typed your own asset-class returns, check them: they now count as growth above inflation.** Ledgr doesn't change them, because it can't tell whether they included inflation.

**What each step does.** On start, Ledgr runs tags 0000 to 0008 in one go. If one fails, nothing is changed.

- **Tag 0000:** the starting point, the 49 steps up to v0.11.3 in one. On a v0.11.3 database, Ledgr checks that every table, column and index is in place. No figure changes.
- **Tag 0001:** removes a lock flag on closed Performance years that nothing used. No figure changes.
- **Tag 0002:** removes the old retirement scenarios table, which nothing used. No figure changes.
- **Tag 0003:** removes an unused default number of Simulation runs. No figure changes.
- **Tag 0004:** removes the Initial Withdrawal Rate. Each Retirement Profile has had its own FI rate since v0.11.3. No figure changes.
- **Tag 0005:** lets a year's gross income be empty. No stored value changes.
- **Tag 0006: each year's property tax becomes one entry.** If a year has more than one, the upgrade adds them together, so the year's total doesn't change.
  - The entry's note lists each amount and assessed value, and keeps your old notes.
  - The assessed value stays only if every entry had the same one. Otherwise it is blank, and so is that year's rate.
  - Years you have already closed keep the property tax they were closed with.
  - If a tax amount in such a year isn't a number, the upgrade stops and names the entry. Start v0.11.3, correct or delete the entry on the House page, and upgrade again.
- **Tag 0007: each correlation between asset classes records where it comes from.** A pair still at Ledgr's old estimate moves to the new value (Changed figures). A pair you changed in the database keeps your value. If your own values don't fit with the new ones, every pair keeps its value. The Simulation then says it runs on Ledgr's older estimates.
- **Tag 0008: each Retirement Profile records where its returns come from,** market history to start. An asset class still at Vanguard's shipped forecast moves to market history's figures (Changed figures). Classes with your own figures, and changes you saved, keep their values.

**To go back to v0.11.3:** stop Ledgr, restore the dump or copy you made, then start v0.11.3. On SQLite, first remove any `-wal` or `-shm` file the upgraded database left. v0.11.3 can't run on an upgraded database. It refuses it, and its message names v0.8.15 by mistake.

### Security

- **The charts' helper library is now es-toolkit 1.54.0, which fixes GHSA-mc5p-3gj7-h877 (high).** Ledgr never calls the affected part (`template`), so no install was exposed.
- **A typo in the Admin group can't lock every Authentik admin out.** An admin signed in through Authentik can only pick a group they are in. Restoring a backup follows the same rule. It keeps today's group names if the backup's Admin group fails it.

### Changed figures

**Contributions and the savings rate**

- **Auto Maximize counts money already put in this year,** at a job that ended, at a second job held now, and in your own accounts. Say $20,000 went into an old job's 401(k) by May, and a $120,000 job starts July 1. It suggested 20%, $7,500 over the limit, and now suggests 7%.
- **The plan's first year counts money an ended job already put in.** $16,000 at one job through May, then $2,000 a month at the next, is held to the $24,500 limit, not $30,000.
- **The Roth IRA check counts every job you hold this year.** A side job, or a job starting later this year, was left out. Someone earning $120,000 plus $40,000 was told $7,500, where the law allows $4,000.
- **Taxes and the Dashboard count a second job held at the same time** in this year's income, tax and withholding so far.
- **A savings goal paid from your brokerage while you work is taxed at that year's rate.** That includes the 3.8% net investment income tax where it applies, and the Social Security its gain makes taxable. A couple on $260,000 of pay now sells $11,037.52 for a $10,000 goal. Before, Ledgr showed no tax.
- **A savings goal dated in a year you're retired is paid from your Portfolio money that year.** Before, it was never paid. Retirement accounts never pay for it. If Portfolio money is short, the goal is paid in part and says so.
- **After a job change, the money in the old job's account counts.** An old 401(k) that nobody pays into now was on no card. It has its own line, marked "(ended job)", and the savings rate counts its money and that job's pay. Say $3,000 went in through your new job and $1,500 through the old one. The rate so far read 65% and now reads 39%.
- **Someone with no current job who pays into their own account now counts.** At $500 a month, their planned year showed nothing and now shows $6,000. The savings rate includes it.
- **Year to date shows the money that went in, not the plan:**
  - A contribution with no money recorded shows $0 once anyone in the household has money recorded. Before, it could show its whole planned year.
  - A card's pre-tax and Roth amounts, and the savings rate's split between them, follow the money that went in. Year-end does too.
  - On a family HSA limit that spouses share, it counts what the other spouse has put in, not their planned year. A card with $0 in could read "Maxed out".
  - Paycheck and the Dashboard show a joint account's money in the view you pick. They showed its planned year in every view.
- **Before the first paycheck of the year, the savings rate so far says "No pay yet".** It divided by the whole year's pay and read too low. A new job with no check yet no longer lowers the household's rate either.
- **A new job's account counts money only from the job's first day.** Without a feed, Ledgr estimated it from January 1. A $90,000 job that began on December 14 showed $8,704 in its 401(k) on December 19. It now shows $0.
- **An account marked inactive on Performance shows the same money to everyone.** Some people saw its whole planned year.
- **"Saved so far this year" on the Dashboard counts what an ended job put in this year,** and the recorded money of inactive accounts.
- **A joint account's IRS limit is the household's,** the same limit Ledgr already held its money to. With a joint family HSA and both spouses 55 or over, it reads $10,750 for 2026, not $9,750. Milestones counts everyone's money against that limit once.
- **Paycheck's shared limit counts what you contribute from your bonus.** So do the room that auto-max works from and What-If's contribution total.
- **A spouse whose IRA limit isn't stored still counts toward the other's Roth IRA room.** That room could read $0.
- **Your own percent-of-pay contribution counts in Year to date, Year-end and the Dashboard's pace.** A contribution set as a percent of pay and not tied to a job counted $0 there, and so did its match.
- **Paycheck's "used" beside an HSA counts your employer's HSA money.** The IRS limit counts it, so the line can now show you over the limit.

**The retirement plan**

- **The Projection no longer counts too much of a contribution you make yourself per paycheck in the year a job starts.** With an IRS limit, it could count a whole year of checks. Say your next job starts on October 1, paid monthly, and you put $500 a check into your own HSA. This year adds $1,500, not $4,000.
- **Switching Contribution Profiles in "Changes by year" no longer brings back the contributions of a job that has already ended.** A job that ended before the year of the switch adds nothing from then on. One limit stays. A job that ends or starts after the switch still counts for whole years, so such a plan can look better than it is.
- **Balances in Today's dollars are priced on the day they are measured.** They read up to a year of inflation too high. No success rate, failure age or verdict changes because of this.
- **The FI year compares your December balance with the FI target at that December's prices.** It could read one year early. This covers Net Worth, the Dashboard, Milestones and Relocation.
- **RMD Smoothing sizes Roth conversions by the spending strategy you picked.** It grew your need by the Spending raise under every strategy, so it often converted too much. If you use it, conversions can change, usually downward. An early retiree's plan that held can now run short, because less money is reachable before 59½. It is off unless you turned it on.
- **RMD Smoothing's limit can be "Same as Bracket Ceiling".** It also uses that limit until you pick a rate. With no limit saved, it used 24%. A limit you already have stays as it is, even one Ledgr filled in when you switched smoothing on.
- **On Portfolio, a brokerage contribution that follows your pay and continues after you retire keeps its raises.** It dropped back in the first retired year. No balance reads this figure.
- **Coast FIRE runs your saved number of trials, 500 unless you pick more.** It always ran 1,000. An age can move by a year, and a search takes about half as long.

**The Simulation's returns**

- **The Simulation's returns come from market history, 1961 to 2026, as growth above inflation.** Your plan's inflation goes on top. Before, Vanguard's forecast already held 2% inflation, and your plan added its own. A 60/40 retiree spending 4% goes from 79% to 91%.
- **Your inflation setting changes prices only.** At 4% inflation the same retiree reads 91%, as at 3% (it read 65%).
- **A plan set to 0% inflation reads lower.** It no longer gets the 2% a year inside Vanguard's figures.
- **With inflation risk on, a year of high inflation also brings higher returns.** Inflation risk costs less than before.
- **Investments' expected return follows your profile's Returns pick and your saved asset-class figures.** It read market history and left your saved figures out. One US stocks class at 3% inflation on Vanguard's forecast reads 7.0%, not 9.8%.

**The Simulation's correlations**

- **How the asset classes move together now comes from market history, 1961 to 2026.** Ledgr worked it out from Federal Reserve, Kenneth French, Bundesbank, Japan Ministry of Finance and US consumer price data. Before, it was Ledgr's own estimate, with no source. US stocks and US bonds now move slightly together (+0.14, was -0.10).
- **Success rates move by up to 2.7 points, mostly down.** For example, a plan at 86.1% reads 83.4%. A 60/40 retiree spending 4% a year goes from 79.5% to 78.9%. Coast FIRE ages, the strategy comparison and analysis, the nest egg, year detail and the year return ranges move with them.

**Relocation**

- **A large purchase in a retirement year now counts,** with its tax, loan payments and ongoing costs. Payments and costs of earlier purchases also continue after you retire. Before, they stopped the day work did. If your Retirement budget already includes a purchase, it counts twice, and the help says so.
- **A purchase's ongoing costs grow with inflation.** Loan payments stay flat. A plan with a home on the list can end with less, move later, or no longer hold.
- **A purchase dated before your move is left out completely.** Its down payment was skipped, but its loan and ongoing costs were still charged. A note names each purchase left out.
- **A one-time purchase after work ends but before retirement, or in a plan's first part-year, costs what it adds.** It carried too little of the year's tax, and could add a Medicare surcharge you don't owe.
- **In Retirement budget mode, both sides start on the same Retirement budget.** A move to the same place could show an FI target gap.

**Net Worth, House and Performance**

- **Net Worth Comparison reads each date's own balances.** It used today's cash, home value, other assets and debts for both dates, so the change in net worth left them out. A past date now reads the last year-end on or before it, and the card says which. With no year-end by then, it says "Not recorded".
- **Property tax is one entry per year, not one per mortgage.** After a refinance, a year could have two entries, and closing the year added both. Deleting a mortgage no longer deletes its property taxes, and you can record property tax with no mortgage. See tag 0006 under Upgrading.
- **A year with only some categories closed keeps the others.** They vanished from the history.
- **Pay that isn't recorded shows as missing, not as $0.** This is for a job with no salary in the Salary Profile. Pages whose totals leave it out name the job.
- **Benchmarks' index returns can move by a few hundredths of a point, once.** Ledgr now works them out from stored daily prices.

**Budget and savings**

- **Expenses' monthly take-home follows your Salary Profile's paycheck schedule, as Budget does.** It spread a year of checks over 12 months. Say you are paid $3,000 every two weeks: it showed $6,500 a month, and now shows $6,000. An extra paycheck that goes to savings isn't counted. One you keep in the budget counts in the month it lands. With no paycheck, the card shows a dash, not $0.00.
- **"Pull In New Pay" and "Update %" on Savings use your active budget column, as the page does.** They used the first column. Say $1,500 is left a month, $500 goes to one goal, and a second goal is set to 50%. "Pull In New Pay" saved $1,250 for the second, not $500.
  - Saved amounts don't change by themselves. If you pressed one of the two with another column active, press that same button again. If you pressed both, type the percent or amount you want.
- **The yearly total beside each budget in the Budget page's list, and "Unspent" on Profiles → Savings, use your active budget column.** They used the first column, so they didn't match the budget you opened. Budgets with month weights were right. Nothing saved changes.
- **Compare Plans' "Budget spending / yr" and "Left after the budget / yr" use your active budget column too.** The projection on the same card already did.
- **A Salary Profile opens each person on their current job, the one Paycheck uses.** With two jobs, or a next job already entered, it could show the later one and count that pay in the total.
- **A contribution linked to a budget line saves the right amount around a job change.** A job with a last day entered was ignored, so the edit wasn't saved. A job that hasn't started was counted, so the amount per check could be wrong. Between jobs, the edit isn't saved until the next job starts. An amount already saved wrong stays: type it again on the line to correct it.
- **A job's extra paychecks fall only inside its own days.** A job with a last day entered kept planned extra paychecks for up to 10 years after it. A job that starts later had them before its start.
  - Savings, Budget, the Dashboard, Expenses and Paycheck now agree.
  - The extra-paycheck panels and Budget's note list both a job with a last day ahead and the next job.
  - Rows already saved are corrected the next time Ledgr writes them: a job edit, a routing save or a Salary Profile edit.
- **The saved extra paycheck follows a change to a contribution, a deduction, other pay or the active Contribution Profile.** It kept the amount from the last time its routing or the active Salary Profile was saved. Switching the active Salary Profile now rebuilds the planned extra-paycheck rows from the new profile. The old profile's planned rows used to stay.
- **It also follows the tax tables and the settings that move take-home pay.** Until now it kept the old amount until the next pay edit. It now follows:
  - a withholding table or contribution limit you edit, and an approved tax-data update;
  - the filing status, the active Retirement Profile's filing status and the spouse link;
  - a Versions restore or a backup import, which brings the planned extra paycheck and its rows up to date with the restored data. They used to stay as the backup saved them;
  - new tax tables that arrive with an update, from when Ledgr starts, and the new year's tables, from January 1.
- **Editing the active Salary Profile in a later year no longer counts that year's raise twice** in the extra paychecks saved for savings. It also updates the extra income kept in the budget.
- **Profiles → Savings shows the live pool for a budget with fewer columns than the active one.** It uses that budget's last column, as its totals do. It was blank.

### Added

- **Close a year in one window.** "Close 2026" on Performance replaces "Finalize 2026". It takes you through the balances, the money in and out, your cash, home and debts, and a review of everything it records.
  - You can correct the year's cash, home value, other debts and income as you close it. Each correction applies to that year only.
  - **Income is optional.** Missing pay no longer stops a close. Leave income blank if you don't know it. Ledgr names whose pay is missing and stores the year's income as not known.
  - You can leave halfway. Balances and money in and out are saved as you go.
  - It works before December 31 too, with today's balances, and says the year isn't over.
  - A linked cash account or card your budget app no longer lists gives a warning. It stopped the close before.
  - Category totals are always the sum of their accounts. To change one, correct the account in Update Performance.
  - A figure you type that isn't a number is named, and the window waits until you correct it. It no longer reads as $0.00.
  - If Ledgr refuses to close the year, the review shows why. The message was hidden behind the window.
- **Historical keeps the year that just ended until you close it,** marked "Not closed yet". From January 1, that year had no row. Its account balances are the year's own. Its cash, home value and other debts are what Ledgr has now, until you close it. The year needs accounts on Performance to appear.
- **A year's gross income can be left unknown.** The Wealth Score, AAW Score and contribution rates that need it show a dash, and Net Worth names the year. An admin can blank a past year's gross income on Historical. Years stored with $0 stay at $0.
- **Each Retirement Profile picks its returns,** beside its Mix: "Market history (1961–2026)", the default, or "Vanguard's forecast". Money Guy, and a Simulation centred on your growth rates, don't use it.
- **The Simulation bar shows growth from now to your plan's last year,** beside today's growth. It compounds a typical run's rate for each year, so a mix that shifts to bonds reads lower.
- **Savings advice that names a monthly amount says whether it fits your budget.** For example: "Fits your monthly budget, which leaves $1,500.00 before savings goals." If it doesn't fit, the note says how much you are short. It shows on Recommendations, Milestones and Contributions. A contribution you pay from the bank counts only if your budget has a line for it.

### Changed

- **The Profile panel's help is shorter and correct.** Every setting has a tip. Vanguard's forecast drops "more cautious": it is lower for US stocks and higher for international stocks, bonds and cash. A Spending raise reads "(in place of inflation)", not "(in dollars)". The profile padlock says it unlocks profile editing on every page.
- **The Fixed Real strategy is now Fixed.** Its spending grows by your Spending raise, not always by inflation.
- **Money Guy shows no stock mix.** It sets growth only, so the Profile panel, the Simulation bar and Strategy Comparison name it alone.
- **The Bracket Ceiling help says what it does under your withdrawal routing.** It was wrong for Waterfall and Percentage, and it now names Roth conversions only when the ceiling limits them.
- **Auto Maximize shows the money its rate puts in this year,** not a whole year: "7% ($4,200 this year)" where it read "7% ($8,400/yr)". For a job that has already ended, it shows no amount.
- **Trials and Tax Mode on Retirement are saved, and every Simulation follows them:** the page's run, Coast FIRE, the Dashboard and the chat. Without the Plan permission they show but can't be changed.
- **The strategy comparison says what it runs:** 200 trials each, in your saved Tax Mode.
- **"Today" under Stop saving runs one Simulation,** not the whole Coast FIRE search. An age already checked isn't run again, and Re-run no longer repeats the Coast FIRE search.
- **While Coast FIRE runs, the banner names the year and step it is checking.**
- **A Simulation that fails shows its error and the Run button.** It is no longer sent again on its own.
- **The Simulation's ranges are named by percent of runs:** "Middle 50% of runs", "Middle 80% of runs" and "Middle 90% of runs", not "half", "four-fifths" and "nine-tenths".
- **The Simulation panel calls your growth rate table by that name,** as Settings does. It said "return-rate table" and "your return table".
- **The Retirement page's "doesn't include" list names more of what Ledgr leaves out:**
  - money put in this year at an employer you haven't entered;
  - the IRA deduction phase-out, the required Roth catch-up for high earners, and the 403(b) 15-year catch-up;
  - the Saver's Match and a Roth employer match;
  - whose age drives growth;
  - the family HSA limit when the spouses aren't chosen;
  - fund fees (expense ratios): over 30 years, about 1.5% off the balance at 0.05% a year, and about 14% at 0.5%.
- **The Coast FIRE card leads with the simulated rate of the year it found.** Today's rate follows on a second line.
- **The Simulation bar names the profile's Returns pick,** for example "Returns: Market history (1961–2026)". Under Money Guy, or when centred on your growth rates, it names those instead.
- **Two Retirement cards say what their figures are.** Under a simulated figure, Nest Egg and End Balance read "Fixed-return plan (your growth rates)". Coast FIRE reads "first-year withdrawal vs spending", not "sustainable vs expenses".
- **Year one's withdrawal has one name, "First-year withdrawal", on every screen and in the chat.** The Dashboard, Compare Plans and the printed report called it "Sustainable withdrawal (before tax)".
- **Performance states a gain that differs from its row's other figures on a quiet line,** not as a warning. Update Performance keeps a difference you accepted.
- **The plan report, Recommendations and the chat give the Spending raise and what your Retirement budget will buy for every strategy.** Before, only the strategies that use the raise had them.
- **For a household already retired, Retirement's balance card is named "Portfolio at Year End",** which is what it shows.
- **A year's unmet need says "(before tax)" when it is counted before tax.** That happens when your strategy sizes the year's withdrawal from your balance. The unmet need is then the withdrawal Ledgr couldn't make. The chart's year box, the table's tips and notices and the chat say so. No amount changes.
- **Each return % says whether it includes inflation.** The asset class table shows each class's return twice: above inflation, and with your plan's inflation.
- **Methodology names market history as the Simulation's default source,** and Vanguard's forecast as the choice beside it.
- **Under the Simulation's correlation table, a line says where the values come from:** market history, Ledgr's older estimates, or your own numbers. Methodology lists the sources.

### Improved

- **Retirement, Profiles and Net Worth Comparison fit phone and tablet screens.** On tablets, Budget puts its profile list above the budget. One Retirement table row could not be read in the dark theme.
- **The Simulation bar is easier to read.** Its top line says what was run: the mix, the returns, the tax mode, the trials and when. Each figure below has a name, a larger number and one short note.
- **Under Guardrails, the Simulation bar's Anchor rate shows the band it defends.** Above the band spending is cut; below it, spending is raised.
- **The Retirement page shows its headline cards first.** Your profile's settings follow in a Profile panel like Simulation, Compute and Display, in three rows: When, Spending and Growth.
- **Budget, Profiles and the Dashboard load less code,** and much of the code behind every page was tidied with no change you can see.

### Removed

- **Retirement shows one stability measure, "vs budget".** "vs strategy" is gone, because it repeated Portfolio Survival.
- **The Initial Withdrawal Rate is gone** from Retirement and Profiles → Retirement. No figure used it.

### Fixed

- **"Set it to at most …" on an over-limit contribution, and the employer match available, no longer take an ended job's money off twice.**
- **A joint card never shows more employer match received than is available.** Its total now adds the two amounts it shows, so it can read a cent different.
- **The Taxes note about a second job names the jobs it counts.**
- **Picking another budget column updates the projection, Compare Plans and Net Worth's FI figure at once.** They could show the previous column for up to 5 minutes.
- **"Unspent" on Profiles → Savings updates right after a change on the Savings page.** It could stay old for up to 5 minutes.
- **A year closed in January no longer takes January's balances.** Update Performance uses that year's last snapshot.
  - SimpleFIN doesn't fill in a balance for a year that is over.
  - A snapshot dated in an earlier year takes no balances from YNAB or Actual Budget, and sends them none.
  - Other pages show a closed or corrected year without a reload.
- **"Today" is your household's day on every page.** Some pages used the browser's day, so near midnight or New Year they could show or save the wrong one. It also holds for the first pages after a restart, and right after you restore a backup.
- **Milestones no longer shows a mortgage that ends on December 31 as paid off a year late.** This affected time zones 12 or more hours ahead of UTC.
- **Benchmarks shows its index lines right after a restart.** They were missing for about 2 minutes.
- **Benchmarks with no index prices shows "Plan's range" under its own header.** Its figures sat one column to the right.
- **In Today's $, the Brokerage page's year table shows the same dollars in its hovers as in its cells.** The hovers showed each year's own dollars. Future $ doesn't change.
  - In Today's $, the parts a balance hover lists don't add up to its change, because the opening balance loses value over the year. Retirement's hovers read the same way.
- **Net Worth Comparison's "Portfolio by Tax Type" names Traditional, Roth, HSA and After-tax,** as other pages do. It showed Ledgr's internal names.
- **Editing something another person deleted says so.** It looked saved. Picking a profile that was just deleted is refused too.
- **Two changes made at the same moment no longer undo each other,** for the Simulation's asset classes and for Contribution Profiles.
- **A demo stays separate from your household.** Opening one doesn't change your time zone. Edits in it no longer appear in your change log.
  - Applying or dismissing a tax data update in a demo, or resetting its data, leaves your own updates alone.
  - On SQLite, a leftover demo cookie no longer shows the demo banner.
- **Savings keeps the cents** when you open and save a monthly amount.
- **The Savings → All Transactions banner reads "1 planned transaction looks settled".** It read "look s settled".
- **Editable transaction amounts show the hand cursor, and several rows and bars show their intended look.** A missing space had cancelled them.
  - These are the projection table's left borders, the Savings summary and budget rows, and the Jobs timeline dot.
  - Also the trajectory rows, the contribution selects, the Update Performance fields and the progress bar's minimum width.
- **Versions shows each action only to someone allowed to use it.** Without the Version permission, the page shows the versions, the schedule and the retention count read-only, with no buttons that fail. Clearing all data shows only to admins.
- **Savings' extra-paycheck rules no longer save on their own when you open them.** Saving a rule or "Apply growth rates" stores the base pay. Without the Savings permission, the rules show read-only, with no "You don't have permission" message on opening. The Dashboard's note on a missing base pay names that step.
- **The extra-paycheck Savings/Budget switch on Paycheck and Salary Profiles is greyed out without the Savings permission.** It looked usable and failed when clicked.
- **Versions no longer shows hints that name buttons you don't have.** Without the Version permission, the upgrade banner says to ask someone who can import backups. An empty list says the next automatic version will appear there.
- **Clearing a tax limit no longer saves 0%.** Negative limits are refused.
- **A cost basis below zero is refused when you add or edit a Performance account.** A basis already stored below zero still reads as it is, and the account's other fields still save.
- **A bonus typed alone for a past year on Historical is refused until you enter the salary,** $0 if there was none. It saved a $0 salary.
- **Recommendations shows an error with Retry when part of it fails to load.** It showed a shorter list.
- **An ended job's contribution says that its job has ended.** Ledgr asked for a salary or a pay schedule.
- **A loan left out of net worth for want of a payoff date is named.** This shows on the Dashboard, Historical, House, Assets and the closing review.
- **An inflation rate saved outside -10% to 20% reads the same on every page,** and a note names it.
- **Notes that need an admin's step now say so.**
- **Wrong help texts are fixed, and the Tax buckets and Brokerage buttons read in dark mode.** Money Guy is named alone, and Coast FIRE's "Already there" reads the same everywhere. Projection Health no longer suggests the strategy you already run. A save that fails on the network no longer blames permission. The RBAC Group Setup heading also reads in dark mode.
- **Access Control lists every permission, Sync included, with what each allows.** The Tax-aware, QCD and paycheck budget-link tips are corrected.
- **"Reset all data" also clears who files your tax return and the chosen Retirement snapshot.** With no people listed, a new contribution or job asks you to add a person first.

### If you run your own scripts

This is only for scripts that call `/api/trpc`. `docs/API_ROUTERS.md` lists today's procedures.

- `retirement.retirementBudgetOverrides` is now `retirement.retirementBudgetChanges` (`list`, `create`, `update`, `delete`). Inputs and answers are the same.
- `projection.computeRelocationAnalysis` groups each side's figures under `result.current` and `result.relocation`, and each side's Budget Profiles and contributions under `scenarios`. These replace the `current…` and `relocation…` fields, `budgetInfo`, `currentContribProfile` and `relocationContribProfile`.
- In `result.warnings` of that answer, and in `notes` of `projection.computeRelocationFiProjection`, a note about a large purchase can be an object, not a sentence.
- `projection.computeRelocationAnalysis` renames `current.savingsRate` and `relocation.savingsRate` to `leftOverRate`, and `savingsRateDrop` to `leftOverRateDrop`. They hold what is left after spending, not a savings rate. The values are unchanged.
- `projection.updateAssetClassOverrides` adds the changes you send to the saved ones. Send `null` to clear them all. An empty list changes nothing.
- `performance.finalizeYear` takes the year's cash, home value, other debts and income as `figures`, and ignores `overrides`. `performance.getYearCloseFigures` is new and returns what Ledgr would store.
- `performance.performanceAccounts.create`, `performance.performanceAccounts.update` and `performance.updateCostBasis` refuse a `costBasis` below zero.
- `assets.upsertPropertyTax` is keyed by year and takes no loan. To change a year already in the list, send `replace: true`.
- `retirement.retirementSettings` no longer returns or stores `withdrawalRate`. Set the FI rate on the Retirement Profile.
- Simulation, Coast FIRE and strategy comparison answers no longer have `spendingStabilityRate`.
- `projection.computeSimulation`'s `simulationInputs` gains `correlationSources`: `history` (the years, or null), `estimate`, and `own` (pairs of class names).
- Each class in `projection.computeSimulation`'s `simulationInputs.assetClasses` gains `compoundedWithInflation`, its `compoundedReturn` with the plan's inflation on top.
- `growthModel.setReturnSource` is new: a Retirement Profile's returns, `history` or `forecast`. `growthModel.get` gains `returns`.
- `projectionByYear[].gapDraw.warnings` is gone from `projection.computeProjection` and from each Simulation or Coast FIRE run's `deterministicProjection`. Read the year's `warnings`, which held the same notes.
- `projectionByYear[]` in the same answers gains `unmetNeedBasis`: `"before_tax"` or `"after_tax"`, set with `unmetNeed`.
- `historical.computeSummary`'s history rows no longer carry `salaries`. Read `salaryDetails`, which holds the same amounts.
- `historical.upsertSalary` refuses a bonus alone for a past year with no salary row. Send the salary first.
- `investments.getCurrentBalances`'s summary gains `sinceSnapshot`, the change since the snapshot.
- The Authentik group names are saved with `settings.rbacGroups.save`. The general settings procedure refuses them.
- A year's gross income, and a balance in `netWorth.computeComparison`, can be `null`.
- A request to `/api/trpc` can hold up to 4 MB.

## [0.11.3] - 2026-12-19

v0.11.3 fixes a critical Node.js security flaw, so update soon. It adds an optional chat that answers questions about your own figures. Each Retirement Profile gets its own investment mix, and its own FI (financial independence) rate and target. Many figures change: the Simulation's most of all, and also Contributions, loans, Savings and Relocation. Sixteen database steps run on start. Each has a number, called a tag here (0033 to 0048).

### Security

- **The image runs Node.js 26.15.1, which fixes CVE-2026-143945 (critical).** In every earlier Node.js 26, malformed JSON sent to the server can crash it, and can let an attacker run code, with no sign-in. The v0.11.2 image is affected. If you run Ledgr without Docker, update Node.js to 26.15.1 and restart Ledgr.
- **The login page no longer offers to create the first admin account once Authentik is set up.** On some installs it still could, to someone who wasn't signed in.

### Upgrading

**Before you upgrade:** back up the database itself. On PostgreSQL, make a `pg_dump -Fc` dump. On SQLite, stop Ledgr and copy the database file, with any `-wal` or `-shm` file beside it. Ledgr also writes a backup on start, before it changes anything. On PostgreSQL that one is a JSON file, not a database dump, and the Docker image has no tool to restore it while Ledgr is stopped. Don't rely on it to go back. Tags 0037, 0038, 0043 and 0044 remove stored columns or tables, so v0.11.2 can't run on an upgraded database. To go back, stop Ledgr, restore that dump or copy, then start v0.11.2 (see Rollback in `docs/OPS.md`). On SQLite, first remove any `-wal` or `-shm` file the upgraded database left. Going back to the v0.11.2 image also brings back the Node.js flaw above.

**Also note down two mixes, if you want to keep them:** your target on Benchmarks, and your Custom glide path if your Simulation runs another preset. The upgrade doesn't carry them over (tag 0035). To see Custom, pick it on the Retirement page, then pick your own preset again. If you leave Custom picked, every profile starts on it.

**After you upgrade, check these:**

1. **Taxes:** your filing status, if it says "from the W-4 at the upgrade, unconfirmed" (tag 0040).
2. **Profiles → Retirement:** each person's Social Security amount (tag 0037), then the mix (tag 0035).
3. **Settings → People → Tax return:** who files, or who the spouses are, if it asks. This applies to households of two or more people.
4. **The first SimpleFIN sync,** if you use SimpleFIN (see "SimpleFIN dates" below).
5. **Your emergency fund's category in YNAB,** if the two are linked. Pushes to some categories now stop (see "YNAB and the emergency fund" below).

**What each step does.** Restoring an older backup runs the same steps. The steps most likely to surprise you come first.

- **Tag 0040: a W-4 no longer stands in for your tax return's filing status.** A W-4 only sets withholding. If you never saved a status, and your active Retirement Profile is on Auto, v0.11.2 read the W-4. The tag saves that same status, so this year's figures don't move. Taxes then asks you to choose your status. From now on, with no saved status and a profile on Auto, taxes read Single until you choose one. A What-If Salary Profile also follows the saved status, not its own W-4.
- **Tag 0037: each person's retirement age, end age, Social Security amount and claiming age live only on their own row** in the Retirement Profile. The household copies are removed. A missing claiming age takes the household's. A missing Social Security amount takes that person's own older setting, never someone else's. With none, it shows "Not set", and the projection warns that it counts no benefit for them.
  - **Check copied amounts.** v0.11.2's own upgrade, or restoring a v0.7 backup, could copy the primary person's Social Security amount to another person. Ledgr can't tell a copy from an amount you typed, so it keeps it. Edit any amount that isn't that person's.
- **Tag 0035: every Retirement Profile gets its own glide path** (its investment mix by age). Each starts on your saved Simulation preset under its new name: More stocks (was Aggressive), Balanced (was Default), Fewer stocks (was Conservative) or Custom. Custom's rows are copied to each profile.
  - **Two mixes are not carried over:** a Benchmarks target that differs from the Simulation's mix, and Custom rows, if your saved preset isn't Custom. To keep one, note it down before you upgrade, then type it into Custom in Profiles → Retirement. That profile's Simulation then runs on it too. The startup log says how many were left out.
  - **Profiles start on Balanced** if Ledgr doesn't know your saved preset, or if it is Custom with no rows. With no Retirement Profile yet, neither your saved preset nor your Custom rows are kept.
  - **An empty growth rate table now means the Money Guy rule,** from the Money Guy Show's Wealth Multiplier. It gives 10% a year to age 20, sliding evenly to 5.5% at the profile's retirement age, and 5.5% after. Before, projections stopped until you typed a rate. A table you typed is kept, unless it exactly equals the rule for retiring at 65.
- **Tag 0043: glide paths lose their own market adjustments.** In v0.11.2, Aggressive and Conservative each changed the Simulation's returns, swings or inflation. The tag removes those stored adjustments, and Simulation figures move (see Changed figures).
- **Tags 0042 and 0048: each asset class records where its figures come from.** A class that still holds Ledgr's old default moves to Vanguard's 30-year forecast. Figures you edited stay as they are. Simulation figures move (see Changed figures).
- **Tag 0047: More stocks, Balanced and Fewer stocks are now published mixes.** The old ones had no source. Each now names its document, date and link on screen, and follows each profile's own retirement age. Simulation figures move (see Changed figures).
  - **More stocks** is Vanguard's Target Retirement Growth Trusts: 95% stocks until 20 years before you retire, 60% when you retire, and 50% from 7 years after.
  - **Balanced** is Vanguard's standard Target Retirement Funds: 90% until 25 years before, 50% when you retire, and 30% from 7 years after. It held 60% at 65 and 50% at 85 before.
  - **Fewer stocks** is John Bogle's rough guide: your share in bonds equals your age. It never holds more stocks than Balanced.
  - **A mix an admin changed stays as it is.** It shows "Your own version", and Settings has a button to go back to Vanguard's mix or Bogle's rule.
  - If you deleted or turned off an asset class these mixes need, your old mixes stay too.
- **Tag 0041: an earlier change to More stocks,** which tag 0047 replaces.
- **SimpleFIN dates (no tag): transactions and balances now fall on your household's day, not the UTC day.** In a time zone other than UTC, a transaction near midnight UTC can move by one day.
  - **The first sync re-dates recent transactions** and reports them as updated. It reaches back 5 days before the last sync, or up to 89 days if syncs were missed. Older transactions keep their UTC day.
  - **In the first days of January, a transaction can move to the other year,** and so can its place in that year's contributions.
- **YNAB and the emergency fund (no tag): pushes to some categories stop.** A push sends the fund's whole target to its linked category. Ledgr now does this only if the category's target holds a balance: a target balance, or a monthly refill up to an amount.
  - **Why:** on a monthly "set aside" target, YNAB asked for the whole amount every month. On a category with no target, YNAB made a monthly one.
  - **What to do:** if a push says the category has no balance target, set one in YNAB. The last amount Ledgr sent stays there until you change it.
  - **Actual Budget isn't affected.** Ledgr already left other kinds of target alone there, and it can create a balance target itself.
- **Tag 0045: each Retirement Profile has its own FI rate,** which sets the FI target. It starts as a copy of the Initial Withdrawal Rate, so no FI target on Net Worth moves.
- **Tag 0046: each Retirement Profile says which spending its FI target covers.** Every profile starts on Today's Budget, as before, so no figure changes. Years finalized before this version have no FI target of their own, and Net Worth marks them.
- **Tag 0036: "Create the first admin" stays closed once anyone has been added.** This affects an install with no local admin account, such as one that signs in only through Authentik. Without a record of finished onboarding, deleting every person reopened it. Anyone who could reach the sign-in page could then make an admin account. An install that reopened it on purpose is not touched.
- **Tag 0039: only one Budget profile can be active.** If several were, the one every page already showed stays active and the rest become inactive. Their items stay. On SQLite, a restored profile whose flag was stored as text now counts as active, so a different profile can become the active one.
- **Tag 0038: the old table of yearly Retirement budget changes is removed.** Those changes are already on each Retirement Profile. No figure changes.
- **Tag 0033: each Relocation year adjustment stores its Budget Profile and column together.** Reload a Relocation page that was open during the upgrade. No figure changes.
- **Tag 0034 (SQLite only): some stored text is rewritten as valid JSON.** This repairs text that an import of a PostgreSQL backup left unquoted before v0.11.0. No figure changes.
- **Tag 0044: the unused refinance rate and term of saved mortgage what-ifs are removed.** No screen ever showed them. No figure changes.
- **Restoring a backup made by this version also runs every step.** Before, Ledgr trusted the backup's version label and skipped them, so a mislabelled backup kept old data shapes.
- **Only if you run your own scripts against `/api/trpc`:** several procedures and fields changed. `docs/API_ROUTERS.md` lists today's procedures. The changes most likely to break a script:
  - `budget.listProfiles` is now `budget.computeProfileTotals`.
  - `retirement.returnRates` is gone. `growthRates.get`, `.save` and `.reset` replace it.
  - `projection.updateGlidePathAllocations`, `projection.getSimulationSummary` and `investments.getSimulationGlidePaths` are gone.
  - `postRetirementInflation` is now `spendingRaise`, and Net Worth's `withdrawalRate` is now `fiRate`.
  - `retirement.retirementSettings.list` no longer returns ages or Social Security. Read them per person.
  - `projection.computeSimulation` no longer takes a preset. It reads the Retirement Profile's mix.
  - A Relocation year adjustment sends `budget`, not `profileId` and `budgetColumn`.
  - `paycheck.deductions.update` needs `ficaExempt`.
  - `savings.savingsGoals.create` and `.update` ignore `isEmergencyFund`. Use `.setEmergencyFund` and `.clearEmergencyFund`.

### Changed figures

**The Simulation**

- **Every Simulation figure can move, for the reasons below.** They don't move the Fixed-return plan (called "Baseline" before), with two exceptions. Under VPW (Variable Percentage Withdrawal), it now sizes spending by your profile's mix, not always Default's. In the Coast FIRE views, its line now grows at your growth rates, not at the mix's typical rate, so its label no longer says "(median rate)".
  - **Every asset class uses Vanguard's 30-year forecasts** (Vanguard Capital Markets Model, October 31, 2026). Before, the figures had no source. US stocks now compound at 6.0% a year with 16.8% volatility, where 10% average and 16% compounded at about 8.9%. Success rates usually fall. If you centre the Simulation on your rate table, a typical run still grows at your table, and only the swings change. Vanguard assumes 2.0% inflation and your plan keeps its own rate, so a higher rate lowers results further.
  - **The Simulation's asset class table shows compounded returns.** A return you saved before stays the yearly average you typed, so it reads lower in the table. Its volatility moves to Vanguard's, unless you typed that too.
  - **A glide path is now only a mix.** In v0.11.2, Aggressive cut swings by 10%. Conservative used lower returns of its own (5% for US stocks), and wider swings in both returns and inflation. Every mix now uses the same return and volatility for each asset class. So a plan on Fewer stocks can read far better than before, and one on More stocks swings more. A return limit you saved for Custom now applies to every mix.
  - **The three built-in mixes are published ones** (tag 0047). Balanced holds fewer stocks from your 50s on, so a plan on it usually ends with less money, and its success rate can fall. If you retire before 65, More stocks and Balanced move toward bonds earlier than before, and Fewer stocks does too if you retire at 62 or younger. VPW's spending, the Benchmarks target and Coast FIRE's Simulation follow the same mix.
  - **Coast FIRE's Simulation follows your profile's mix.** It always ran on Default before.
- **"vs budget" now measures the spending each year delivered,** against a budget that keeps growing. A simulated future that ran out of money could still read as on budget. And for Spending Decline, RMD-Based, Constant %, Endowment, Vanguard Dynamic and VPW, the Retirement budget stayed flat in dollars. It now grows by your Spending raise, or by inflation if you set none: at 3%, $90,000 reads $157,815.54 in year 20. "vs budget" falls for many plans. Spending Decline reads low by design, because it spends less each year in today's dollars.
- **"vs strategy" now compares each year with the strategy's own target for that year.** A strategy that lowers spending by design read as failing. Spending Decline on its planned 2% decline read 0%. It now reads 100% if the money lasts in every run. The figure now tracks Portfolio Survival.
- **Portfolio Survival now fails a plan whose money is gone.** For Constant %, Endowment, Vanguard Dynamic, VPW and RMD-Based, a balance of $0 asked for $0, so the plan passed. Now such a year owes the Retirement budget less Social Security.

**The retirement plan**

- **RMD-Based spending starts at each person's own RMD age:** 73 if born 1951–1959, 75 if born in 1960 or later, and 72 if born earlier. It started at 72 for everyone, on the primary person's age. Until then, that person's share of the money follows the Retirement budget.
- **Spending Decline carries on from last year's amount.** A budget typed for one year, or a loan that ends, now changes the years after it too.
- **Pay and savings before retirement:**
  - A negative raise now lowers pay each year. Pay stayed flat before.
  - A contribution set to the maximum stays at each year's limit, catch-ups included. Other dollar contributions that grow with IRS limits follow their own limit.
  - Contributions that grow faster than pay are no longer cut back to this year's savings rate.
  - With pay but no contribution accounts, the plan saves 0%, not an assumed 25%. A plan that relied on this can now run out of money.
- **The HSA catch-up stays at $1,000 a year,** as the law sets it. It grew with your IRS limit growth rate, 2% a year unless you changed it.
- **A brokerage goal now gets its full target after tax.** The sale also covers its own capital gains tax. If half of each sale is gain, taxed at 15%, a $10,000 goal sells $10,810.81. The gains rate is 0% where your taxable income sits in the 0% bracket.
- **A job that ended this year counts less taxable pay in the projection,** by its pre-tax payroll money.
- **"Today's $" starts from the portfolio snapshot's year,** not the current one, on Retirement, Brokerage, Tax Buckets and Relocation. Figures were too low with a snapshot from an earlier year.
- **The first retirement year's withdrawal is in today's dollars everywhere,** plan comparison included. It is dated from the first year that spends.
- **"Avg (Accumulation)" averages the growth rate at each working age,** not the table's rows. It moves if your rates step down before retirement, and so does the dashboard's growth figure. With no rate, it reads "—", not 7%.
- **Projection health's stress test now changes only growth.** "Weak markets" and "Strong markets" are your own plan with growth 2 points lower and higher. The old rows replaced your inflation, raise and withdrawals too. Nest eggs are in today's dollars.

**Taxes and limits**

- **Only the people on your tax return count toward its 65+ amounts.** A parent who lives with you no longer adds to your deduction or your Medicare surcharge.
- **Only the two spouses on a joint return share IRA room and a family HSA limit.** Anyone else is held to their own pay and coverage. With three or more people, choose the spouses in Settings → People. Until you do, nobody's 65+ amounts and no shared limit count.
- **An IRS limit missing from your tax data no longer counts as $0.** Contributions that need it aren't held to a limit, and a note says so.
- **When this year's tax data is missing,** Paycheck and Taxes still read ages and ended jobs in this year, not in the older tax year.
- **Paychecks, a loan's Paid Off Date and a mortgage what-if's first month count on your household's day,** not the UTC day. Near midnight, a payday could count a day early or late.

**Contributions**

- **Projected now shows this tax year's money.** A job that starts or ends this year counts only the checks it pays. Say $500 goes in from each monthly check, and the job ends on June 30: it showed $6,000 and now shows $3,000. The Year-end estimate stops at a job's last check too.
- **Year to date counts each account's money once.** A joint contribution counted the whole account again, so $3,000 paid in could show as $6,000. Now everyone who pays into an account shares its money so far, and the totals and the savings rate follow.
  - **A contribution with no share reads $0 so far,** not its whole planned year. Say one payroll contribution put in the whole $3,000. Another person's $500 a month went from $6,000 to $0 so far, and in March its Year-end estimate is $5,000.
  - **Money from a job that ended this year** shows on that person's other contributions to the account. Say your old job put in $3,000 and you now add $500 a month: your card reads $3,000 so far. With no other contribution of yours there, or no current job, it shows on the account's joint contributions. With none of those, no card shows it.
  - **An old job's share counts only the checks it paid.** It kept growing after the job ended, and a job that ended in an earlier year took a share too. Say $3,000 is in by March 7, from one person's 5% of $120,000 and another's old job at 5% of $60,000, which ended February 13, both paid every two weeks. The first person's card goes from $2,000 to $2,307.69.
  - **A viewer without the portfolio permission** sees joint contributions' share of the figures stored at the last Performance update, as for people's own.
- **Joint contributions to the same account are one card with all their money.** The card showed only one contribution's money.
- **The HSA room of spouses who share a family limit counts both spouses' money.** With $1,000 each against $8,750, each now sees $6,750 left, not $7,750.
- **The employer match you can still get stops at your IRS limit.** A high earner could see a match that no allowed contribution could reach.
- **A savings rate that ends in exactly half a percent rounds up,** so 14.5% reads 15% and meets a 15% target.
- **The savings rate counts everyone with a current job.** Milestones left out the pay of someone who saves nothing. Two earners at $100,000, one saving $30,000, read 30% there and now read 15%. On Contributions, it now counts someone whose job pays only a bonus.
- **After a job change, the savings rate so far and for Year-end counts the old job's pay and its money together.** Say the old job paid $6,923 and put in $3,000, and the new one has paid $4,615: the rate so far is 26%. If no card shows the old job's money, such as an old 401(k) that nobody pays into now, the rate counts neither.

**Loans and debts**

- **A loan's last payment clears it.** The schedule left a few dollars owed for ever.
- **A mortgage what-if counts its one-time payment.** It was saved but ignored.
- **Refinancing:** a 0% rate no longer shows a $0 payment. "Current Payment" no longer includes extra payments. Time saved counts from the loan you refinanced, not from an unrelated paid-off one.
- **A loan you paid off early shows the payoff as time and interest saved.** Once its Paid Off Date passes, every page shows it as paid off.

**Savings and spending**

- **Dollar goals fill first, and percent goals share what is left.** Percent goals took their share of the whole surplus before, so goals could add up to more than you had. Percents that total over 100% scale down.
- **A loan you made yourself from the emergency fund counts once.** It was taken off twice, so Sinking Funds read too high and the true balance too low.
- **If your data marks two emergency funds, every page now reads the same one:** the first active one in your fund order. The other showed the first one's balance and target. It now shows its own, as an ordinary fund, and Total Saved counts its own balance. A push now sends it a monthly amount. If its linked category has a target balance, the push skips it until you change or remove that target. In YNAB, a monthly refill target is replaced by the monthly amount.
- **Upcoming withdrawals count every repeat** in the years the Savings page shows, and leave out transfers between funds. The dashboard's Savings Goals card can show a shortfall it missed before.
- **The Expenses year-over-year table counts split transactions by their parts.** It tracks categories through a rename, and keeps two categories with one name apart. With Actual Budget, it also counts accounts closed since. With YNAB, it leaves out income categories whatever their name.

**Net Worth and Performance**

- **The home's cost basis counts every improvement to date.** A $400,000 house with $20,000 of improvements in earlier years read $400,000.
- **The FI target no longer reads $0** when the Budget page's saved column is past the profile's last one. It reads the last column, as the projection does.
- **Current Balances shows "—"** when it can't tell how an account with no holdings changed. It can now also show money added to an account whose balance had been steady.
- **A year whose withdrawals make its return meaningless gets a note** and no longer counts in the linked return over several years.
- **Editing a Performance category's figures updates its return.** In a finalized year, the edit also carries into Portfolio and later years' lifetime totals.

**Relocation**

- **A large purchase in a working year now takes its cash out of the projection that year,** with the tax to raise it. Only its loan payments and monthly costs counted before. Cash for a purchase in a retirement year is still left out, and a note says so. A financed purchase with no loan term counts as paid in full.
- **The earliest move tries every working year,** so it no longer skips one that works. The first year has one verdict, not two that could disagree. A move while you still work now retires on the relocation's own Retirement budget.
- **Your current budget starts on the Budget page's active column,** not always the first. In Retirement budget mode, the relocation side starts on the Retirement budget's column.
- **Ages count by year, as the projection's do.** If your birthday falls after the latest snapshot, they read one higher.
- **The analysis no longer reads an old saved scenario's withdrawal rate** for its FI targets. It reads the active Retirement Profile's FI rate.

**Milestones**

- **Money Guy's savings target at 50 is 6.5 times income,** not 6.4. Targets from 41 to 59 move with it. From 50, any car or student loan counts as high-interest debt.

### Added

- **Chat: ask questions about your own figures (beta).** It is off until an admin saves an Anthropic API key in Settings → Integrations → Chat. Then everyone signed in sees an "Ask" button on every page. It stays off on a demo.
  - **What it answers:** retirement, pay and savings, budget and spending, net worth, investments, and how Ledgr works a figure out. It can't change your settings or data, and it has no web search. Ledgr checks the figures in each answer against the ones it sent. If they don't match twice, you see Ledgr's own figures instead. It can still be wrong, so check a figure on its page.
  - **What it needs:** your own Anthropic account, which Anthropic bills for use. An admin picks the Claude model and how hard it works. Each person can ask 50 questions a day, and each question can look up your data 8 times. An admin can change both limits.
  - **What it sends:** your question, the open conversation, your active profiles' names, and the real names and amounts each lookup returns go from your server to Anthropic. A lookup can send more than the answer needs: one about your emergency fund sends every savings goal's name and balance. "Hide amounts" hides them on your screen only. No lookup sends saved passwords or keys, a birth date, or a list of bank transactions. But ages show a birth year, and one merchant's total for a year can be a single purchase. Runs of five or more digits in names and notes, such as account numbers, are hidden, but not in what you type.
  - **What it keeps:** Ledgr saves no conversation and stores the key encrypted. Each lookup has only the asking person's permissions. When someone who isn't an admin restores a backup, today's chat settings stay. Before you turn it on, read "Is the chat secure?" in Help: it lists what each lookup sends.
- **Choose each Retirement Profile's mix.** Pick More stocks, Balanced or Fewer stocks, or keep your own Custom mix, on Retirement or in Profiles → Retirement. Anyone with the scenario permission can pick or edit it. Benchmarks, Milestones, VPW and Projection health read the same mix, so Benchmarks no longer has a target of its own to edit.
  - **Money Guy is a fifth mix.** A typical Simulation run then grows at Money Guy's yearly rates: 10% up to age 20, sliding to 5.5% when the plan retires. Its swings come from Balanced. These rates are Money Guy's own, not a forecast. On Vanguard's forecasts, Balanced grows slower while you work and a little faster early in retirement, so a plan can read better or worse on Money Guy.
- **Settings → Reference Data → Growth and glide paths** holds the growth rates and the three shared mixes. Each names what it is based on. An admin can change each, and go back to the published one.
  - The Fixed-return plan grows at the growth rates. The Simulation draws its returns from the mix.
  - "Centre the Simulation on my rate table" makes a typical Simulation run grow at your rates instead. It is off at first.
- **Each Retirement Profile has its own FI rate and "FI target spending",** in Profiles → Retirement. Your FI target is that spending divided by the rate. The old Initial Withdrawal Rate still shows there, but no figure reads it. Retirement's "Initial Rate" view is gone. The target can cover Today's Budget, or the Retirement budget less everyone's Social Security. If Social Security covers all of it, Net Worth and Milestones say so. Finalizing a year now records its FI target, so a later change doesn't move it.
- **The Retirement chart shows more about each year.**
  - Its year box sets your rates beside the Simulation's, and gives the share of runs with a negative return.
  - "Example runs" draws three real runs: near the bottom tenth, in the middle, and near the top tenth.
  - A table under the chart also lists accounts that get no contributions.
- **Expenses: "Spending at a Merchant"** totals what you spent at one store or payee each year. It searches this year and last, or up to 10 years back, in YNAB or Actual Budget.
- **Settings → People → Tax return:** choose who files a Single, Head of household or Qualifying surviving spouse return. Ledgr also tells you when a joint return's spouses aren't chosen.
- **Recommendations: "What your plan assumes"** tells you when your Retirement budget will buy less over time, and how deep the spending cuts go in the worst tenth of Simulation runs.
- **Savings: choose your emergency fund.** "Set as Emergency Fund" is in a fund card's "⋯" menu. Before this, no screen could set it. A box first says what changes, and the fund you had before becomes an ordinary one.
  - "Make this an ordinary fund", on the Emergency Fund Detail card, undoes it.
  - The emergency fund can't hold other goals or sit inside another fund.
- **Savings: "Relink API"** moves a fund to another budget app category without unlinking it first.
- **Help: "What each page shows" and "How Ledgr checks its figures".**

### Changed

- **Pages load faster, and so does the Simulation.** It now runs on every CPU the container can use, up to 8, and shows early results while it runs. Each worker holds about 150 MB of memory and stops after 15 idle minutes. Set a CPU limit on the container to use fewer.
- **The Salary, Contributions, Savings and Retirement profile tabs look and work alike,** with "+ New" in the same place on each.
- **Market prices load in the background,** not while a page waits. Holdings show the newest stored price. For about 2 minutes after a restart, Benchmarks shows no benchmarks.
- **New names for the same things:**

  | Before                                             | Now                                                                    |
  | -------------------------------------------------- | ---------------------------------------------------------------------- |
  | Baseline                                           | Fixed-return plan                                                      |
  | Lifetime Income Stability, Yearly Income Stability | Lifetime Stability, Yearly Stability                                   |
  | Post-Retirement Raise                              | Spending raise                                                         |
  | Return Rates                                       | Growth rates                                                           |
  | Budget Source (Profiles → Retirement)              | Budget profile                                                         |
  | GK anchor rate                                     | Anchor rate                                                            |
  | Assumptions (the band on Retirement)               | Profile settings                                                       |
  | Est. Withdrawal (dashboard)                        | Sustainable withdrawal (before tax)                                    |
  | Portfolio withdrawal (Retirement chart)            | Withdrawal (before tax)                                                |
  | ref. rate (Simulation)                             | First-year rate: the first year's withdrawal as a share of the balance |
  | Scenario (Retirement's four buttons)               | Stop saving                                                            |
  | Fixed-return plan (Retirement's first button)      | At retirement (Already retired, if you are)                            |
  | Coast FIRE (button)                                | As early as possible (Coast FIRE)                                      |
  | Coast FIRE (Today) (button)                        | Today                                                                  |
  | Coast FIRE (Custom) (button)                       | At an age I pick                                                       |
  | Auto-load simulation (Settings)                    | The projection                                                         |
  | Auto-load simulations (Settings)                   | The Simulation                                                         |
  | Always prefetch Coast FIRE simulations (Settings)  | The Coast FIRE Simulation                                              |

- **Retirement's buttons and settings say what they do.** The four buttons choose when saving stops, not which calculation runs, so the group is "Stop saving", and each choice shows the fixed-return line and, once it has run, the Simulation. The three automatic runs sit under "Run automatically" in Settings. What they do is unchanged.

- **The Spending raise reads one way, such as "2.5% a year (in dollars)",** or "Follow inflation" when none is set. "In dollars" means it replaces inflation and isn't added to it. It shows for every strategy, because it grows every strategy's Retirement budget. The setting itself shows a second decimal only when your saved rate has one, such as "2.25% a year (in dollars)".
- **The Profile settings box on Retirement shows every setting at once,** Social Security included, with nothing to expand.
- **Profiles → Retirement says how your strategy spends the budget,** and never locks the budget's settings.
- **The Simulation's growth tile shows the rate a typical run compounds at,** not the higher yearly average. Its tip gives the average.
- **Projection health warns about the right things:**
  - Growth: only a typed rate above the Money Guy rule's rate for that age.
  - Salary growth: more than 2% a year after the plan's inflation, for each person whose pay still grows. It was more than 4% before inflation, for one person only.
  - The growth and inflation warnings no longer stay hidden when no salary raise is saved.
- **The Strategy Guide's stability notes describe today's measures.** It said Spending Decline always reads 0% stability, and three other strategies 3–5%. Each note now says what moves that strategy's "vs budget".
- **The strategy-gap warning is gone.** "vs strategy" now counts only years the money falls short, so it had nothing left to warn about.
- **Retirement says why its two results differ.** A line under them gives the yearly growth of the Fixed-return plan and of a typical Simulation run, and where each comes from. It shows when the two are at least half a point apart.
- **Coast FIRE says which answer you see.** Until its Simulation runs, the dashboard and Contributions mark the answer as the Fixed-return plan's. If you are already retired, it says whether the plan passes.
- **Years in the plan show everyone's age,** such as "2033 (Alex 46, Sam 42)".
- **Each person sets their own end age and Social Security start age** on Retirement and in Profiles. One control set the same age for everyone before.
- **Duplicating a Retirement Profile no longer activates the copy.** It opens for viewing, and your figures stay as they are until you activate it. You can also pick which profile to copy.
- **Recommendations follow the Financial Order of Operations.** The first open step leads, and later steps sit under "After that".
- **Milestones ask for less that doesn't apply:**
  - A home your investments could pay off counts as on track.
  - Term life insurance drops off at your FI target, or when you tick "No one depends on our income".
  - A contribution step never asks for more than a paycheck has left.
  - A brokerage goal past its year asks to be updated or closed.
- **A shared account is named by the people who own its parts,** such as "Alex & Sam IRA", not "Joint".
- **Brokerage's yearly table opens in Today's $,** and the Retirement chart opens with Income off.
- **Finalizing a year stops while a mapped cash account or card is missing from your budget app.** It would have saved a total that was too low for good. Sync, or fix the mapping, then finalize.
- **A household has one primary person.** Marking someone primary clears the mark on anyone else.
- **A saved Spending raise must be from -10% to 20%.** The projection already held it to that range. Views in today's dollars now hold an older out-of-range inflation rate to it too.
- **The House page's property taxes show the year alone.** With more than one loan, each year also named a loan.
- **Benchmarks marks an asset class amber sooner:** once it is off by 5 points or, for a target of 5% or more, by a quarter of that target.
- **Net Worth says "No portfolio snapshot yet."** when there is none, not $0. Finalized years still show.

### Fixed

- **A new install can be set up fully.** Two pages sent you to Settings for controls it doesn't have. Profiles → Retirement now asks for your ages, inflation and an optional Social Security amount. Left blank, that amount is "Not set", not $2,500 a month. The Budget page can create or activate a profile when none is active.
- **Missing data shows as missing, not as $0.**
  - Contributions and Paycheck name each contribution they can't size for want of pay, and each ended job they can't price.
  - Net Worth and Debts name mapped credit cards your budget app no longer lists. Budget items and goals linked to a deleted category show no figure.
  - A holding with no price is listed under "Not counted", and uninvested cash and cost-basis suggestions allow for it.
  - Tax Buckets and the projection name each Roth account with no basis entered.
  - An emergency fund with no essential expenses asks for them. It read "Fully funded".
- **Saved credentials Ledgr can't read no longer break a page or a sync.** This covers YNAB, Actual Budget, SimpleFIN, Tiingo and SEC. The card in Settings → Integrations says so, and saving the credential again fixes it. A changed `ENCRYPTION_KEY` is the usual cause.
- **Budget app syncs fail more clearly.**
  - A push to a deleted category stops before it changes anything and tells you to link it again.
  - A push from Savings names each fund it left out, the reason, and what to change in YNAB or Actual Budget.
  - A push that Actual Budget rejects fails after one try, not six.
  - A rate limit of more than 30 seconds fails at once.
  - A message names an admin when only an admin can fix the problem.
- **Pages read new data at once after a background sync, a backup import or a failed save.** Old figures could show for up to 5 seconds.
- **When Ledgr refuses one of two quick edits, the field goes back to the right value.**
- **Typed percentages save and show exactly.** A 7% match cap showed as 7.000000000000001.
- **Opening a saved negative number and leaving the field no longer turns it positive.** A saved -1% became +1%, for example. A field you don't change now saves nothing.
  - You can type a negative for inflation, raises, growth rates and manual cash.
  - Contributions, deductions, account balances, other debts, tax limits, Social Security amounts, the salary cap, the Retirement budget's set amount, and a fund's monthly saving and target refuse one. Pay amounts still ignore a typed minus sign.
- **The salary cap and the Retirement budget's set amount keep the cents you type.** Typing 5000.50 saved 500050. These two, and a fund's monthly saving and target, now refuse an amount with more than 2 decimals and say so.
- **A refused old backup now says how to restore it.** This is for a backup whose pay entries Ledgr can't read. One from before v0.7.6 needs its own install upgraded to v0.7.11 first. The old message gave steps that didn't work for it.
- **The Simulation no longer stops with an error** for some couples with Roth conversions and RMD smoothing on.
- **Two accounts with one name no longer merge into one contribution card.** The card adds the institution when the names match.
- **A joint account with no job can't use Payroll Deduction,** because there is no paycheck. One already saved counts as paid outside payroll, with a note.
- **Taxes in Retirement says brokerage gains tax "Varies with income".** It showed a fixed rate that the projection never read. No figure changes.
- **Notes and help name the right place for a Retirement Profile's settings:** Profiles → Retirement. Some named screens that don't exist. The Budget page's note links there too. It opened the Retirement page, where you can't set the Retirement budget.
- **The year box explains a $0-cost Roth draw correctly:** tax-free, or growth taxed at a 0% rate.
- **Relocation opens a saved scenario whose large purchase holds an out-of-range value,** with a note, where it refused before.
- **Each extra-paycheck panel shows its own job's net pay,** not the person's first job's.
- **Dashboard cards that fail to load say so and offer Retry.** Current Balances could vanish.
- **A loan whose payment never pays it off gets a note.**
- **Retirement's layout no longer jumps while it loads.**

Older releases: CHANGELOG.md at tag v0.12.0.
