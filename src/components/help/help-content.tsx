"use client";

import Link from "next/link";
import { ProseSection } from "@/components/ui/prose-section";
import { SettingsLink } from "@/components/ui/settings-link";
import {
  TrendingUp,
  Palmtree,
  Home,
  Building2,
  CreditCard,
  ScrollText,
  Wrench,
  Save,
  Settings,
} from "lucide-react";

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="bg-surface-sunken border-default rounded border px-1.5 py-0.5 font-mono text-xs">
      {children}
    </kbd>
  );
}

const HELP_LINK = "text-blue-600 underline hover:text-blue-700";

function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={HELP_LINK}>
      {children}
    </Link>
  );
}

/* ── Main content ── */

export function HelpContent() {
  return (
    <div className="space-y-3">
      {/* ── Quick overview ── */}
      <div className="text-muted space-y-2 pb-2 text-sm">
        <p>
          Ledgr is a self-hosted personal finance dashboard. It brings together
          your income, budgets, investments, savings, and retirement planning
          into one place so you can see your full financial picture and run
          what-if scenarios on your own server.
        </p>
        <p>Click any section below to learn how that part of the app works.</p>
      </div>

      {/* ── Getting started ── */}
      <ProseSection title="Getting Started" defaultOpen>
        <p>
          When you first log in, the <strong>Onboarding Wizard</strong> walks
          you through the essential setup steps:
        </p>
        <ol className="ml-2 list-inside list-decimal space-y-1">
          <li>
            <strong>Add people</strong> &mdash; Create household members in{" "}
            <SettingsLink
              tab="general"
              section="people"
              className={HELP_LINK}
            />
            . Each person gets their own paycheck, tax bracket, and contribution
            limits.
          </li>
          <li>
            <strong>Set IRS limits</strong> &mdash; Review the current-year
            401(k), HSA, and IRA limits under{" "}
            <SettingsLink
              tab="taxdata"
              section="limits"
              className={HELP_LINK}
            />
            . These are pre-populated but can be adjusted.
          </li>
          <li>
            <strong>Configure a paycheck</strong> &mdash; Head to the{" "}
            <NavLink href="/paycheck">Paycheck</NavLink> page to enter gross
            salary, deductions, and contribution elections. This drives numbers
            across the rest of the app.
          </li>
          <li>
            <strong>Connect a budget API</strong> (optional) &mdash; If you use
            YNAB or Actual Budget, link them in{" "}
            <SettingsLink tab="integrations" className={HELP_LINK} /> to
            automatically sync budget categories and balances.
          </li>
        </ol>
        <p>
          Once these basics are in place, the Dashboard will populate with
          meaningful cards. You can always refine things later &mdash; every
          page works independently.
        </p>
      </ProseSection>

      {/* ── Navigation ── */}
      <ProseSection title="Navigation & Layout">
        <p>
          The app is organized into a <strong>sidebar</strong> on the left with
          seven groups: <em>Cash Flow</em>, <em>Investments</em>,{" "}
          <em>Net Worth</em>, <em>Upkeep</em>, <em>Planning</em> (what-ifs and
          long-range plans), <em>Insights</em> (how you&rsquo;re doing and what
          to do next), and <em>System</em>, plus the Dashboard at the top and
          Help at the bottom.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Quick search</strong> &mdash; Press <kbd>Cmd</kbd>+
            <kbd>K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> on Windows) and type a
            page or what&rsquo;s on it &mdash; &ldquo;HSA limit&rdquo;,
            &ldquo;FI&rdquo;, &ldquo;savings rate&rdquo;.
          </li>
          <li>
            <strong>Collapse the sidebar</strong> &mdash; Click the{" "}
            <Kbd>Collapse</Kbd> button at the bottom of the sidebar to switch to
            icon-only mode. Click again to expand.
          </li>
          <li>
            <strong>Mobile</strong> &mdash; On smaller screens, tap the
            hamburger menu to open the sidebar as an overlay.
          </li>
          <li>
            <strong>Theme</strong> &mdash; Toggle dark/light mode from the
            sidebar footer. Your preference is saved in the browser.
          </li>
          <li>
            <strong>Data freshness</strong> &mdash; The sidebar shows when data
            was last refreshed from your budget API (if connected). Hover to see
            a breakdown by data type. Click the row to trigger a manual sync, or
            let auto-sync handle it automatically when data becomes stale
            (configurable in{" "}
            <SettingsLink
              tab="integrations"
              section="syncBehavior"
              className={HELP_LINK}
            />
            ).
          </li>
        </ul>
      </ProseSection>

      {/* ━━ NET WORTH ━━ */}
      <h3 className="text-faint pt-2 text-xs font-semibold tracking-wider uppercase">
        Net Worth
      </h3>

      {/* ── House ── */}
      <ProseSection title="House" icon={Home}>
        <p>
          The <NavLink href="/house">House</NavLink> page tracks your primary
          residence.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Home value</strong> &mdash; Current estimated value,
            optionally synced from your budget API.
          </li>
          <li>
            <strong>Home improvements</strong> &mdash; Log renovations and
            upgrades with year and cost. These factor into your asset
            calculations.
          </li>
          <li>
            <strong>Property taxes</strong> &mdash; Track assessed values and
            tax amounts year over year.
          </li>
          <li>
            <strong>Utilities</strong> &mdash; Gas, water, and electric history
            now lives in the <NavLink href="/upkeep/utilities">Upkeep</NavLink>{" "}
            section (see below).
          </li>
        </ul>
      </ProseSection>

      {/* ── Assets ── */}
      <ProseSection title="Assets" icon={Building2}>
        <p>
          The <NavLink href="/assets">Assets</NavLink> page tracks the value of
          everything you own outside of investment accounts.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Real estate</strong> &mdash; Primary home value (linked from
            House page).
          </li>
          <li>
            <strong>Vehicles</strong> &mdash; Track car and vehicle valuations.
          </li>
          <li>
            <strong>Other assets</strong> &mdash; Collectibles, jewelry, or
            anything else with monetary value.
          </li>
          <li>
            <strong>Inline editing</strong> &mdash; Click any value to update it
            directly.
          </li>
          <li>
            <strong>Sync badges</strong> &mdash; Items synced from your budget
            API are marked so you know which are automatic vs. manual.
          </li>
        </ul>
      </ProseSection>

      {/* ── Liabilities ── */}
      <ProseSection title="Liabilities" icon={CreditCard}>
        <p>
          The <NavLink href="/liabilities">Liabilities</NavLink> page tracks all
          your debts and loans.
        </p>
        <h4 className="text-secondary font-semibold">Key features</h4>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Active loans</strong> &mdash; Cards showing each loan with
            balance, interest rate, and monthly payment.
          </li>
          <li>
            <strong>Amortization table</strong> &mdash; Full month-by-month
            breakdown of principal vs. interest for any loan.
          </li>
          <li>
            <strong>Refinance calculator</strong> &mdash; Compare your current
            loan terms against a new rate and term. See break-even point,
            monthly savings, and total interest saved.
          </li>
          <li>
            <strong>What-if section</strong> &mdash; Model different payoff
            scenarios &mdash; extra payments, lump sums, or accelerated
            schedules.
          </li>
          <li>
            <strong>Refinance history</strong> &mdash; Track past refinances for
            reference.
          </li>
          <li>
            <strong>Historical loans</strong> &mdash; Loans you&rsquo;ve paid
            off are preserved for historical tracking.
          </li>
        </ul>
      </ProseSection>

      {/* ── Trends ── */}
      <ProseSection title="Trends" icon={TrendingUp}>
        <p>
          The <NavLink href="/networth">Trends</NavLink> page visualizes your
          net worth over time &mdash; the big-picture view of your financial
          journey.
        </p>
        <h4 className="text-secondary font-semibold">Visualizations</h4>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Net worth line chart</strong> &mdash; Your net worth trend
            over time.
          </li>
          <li>
            <strong>Journey to Abundance</strong> &mdash; A milestone chart
            showing progress through financial stages.
          </li>
          <li>
            <strong>Location pie chart</strong> &mdash; Where your money lives
            (brokerage, retirement, property, cash, etc.).
          </li>
          <li>
            <strong>Tax location pie chart</strong> &mdash; Pre-tax vs. tax-free
            vs. after-tax breakdown.
          </li>
          <li>
            <strong>Composition</strong> &mdash; Assets minus liabilities
            breakdown.
          </li>
          <li>
            <strong>Year-over-year table</strong> &mdash; Compare net worth
            across years to see growth trends.
          </li>
          <li>
            <strong>Financial Independence card</strong> &mdash; Tracks progress
            toward your FI target.
          </li>
        </ul>
        <p>
          You can toggle between <strong>market value</strong> and{" "}
          <strong>cost basis</strong> to see your net worth with or without
          unrealized gains.
        </p>
      </ProseSection>

      {/* ── Historical ── */}
      <ProseSection title="Historical" icon={ScrollText}>
        <p>
          The <NavLink href="/historical">Historical</NavLink> page is a
          year-over-year ledger of your financial history.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Column groups</strong> &mdash; Toggle visibility of data
            categories: Net Worth, Performance, Portfolio, Assets, Liabilities,
            Income, and Tax.
          </li>
          <li>
            <strong>Editable cells</strong> &mdash; Correct historical income,
            tax rates, or other values by clicking directly in the table.
          </li>
          <li>
            <strong>Job history</strong> &mdash; Track employment changes and
            their income impact.
          </li>
          <li>
            <strong>Notes</strong> &mdash; Add context to any year (e.g.
            &ldquo;bought house&rdquo; or &ldquo;changed jobs&rdquo;).
          </li>
        </ul>
      </ProseSection>

      {/* ━━ UPKEEP ━━ */}
      <h3 className="text-faint pt-2 text-xs font-semibold tracking-wider uppercase">
        Upkeep
      </h3>

      {/* ── Utilities ── */}
      <ProseSection title="Utilities" icon={Wrench}>
        <p>
          The <NavLink href="/upkeep/utilities">Utilities</NavLink> tracker
          keeps monthly gas, water, and electric cost &amp; usage as standalone
          home-management records. It is independent of the budget and
          projection &mdash; purely historical reference.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Annual trend</strong> &mdash; A per-utility chart of yearly
            cost, so spikes and long-term creep are obvious at a glance.
          </li>
          <li>
            <strong>Collapsed by year</strong> &mdash; The latest year is open
            by default; click any year to expand its monthly detail.
          </li>
          <li>
            <strong>$ / unit</strong> &mdash; Cost per ccf (gas), gallon
            (water), or kWh (electric), computed automatically.
          </li>
          <li>
            <strong>Editing</strong> &mdash; Unlock a service to add, edit, or
            delete a monthly reading.
          </li>
        </ul>
      </ProseSection>

      {/* ━━ PLANNING ━━ */}
      <h3 className="text-faint pt-2 text-xs font-semibold tracking-wider uppercase">
        Planning
      </h3>

      {/* ── Retirement ── */}
      <ProseSection title="Retirement" icon={Palmtree}>
        <p>
          The <NavLink href="/retirement">Retirement</NavLink> page is a
          full-featured retirement planner powered by simulation.
        </p>
        <h4 className="text-secondary font-semibold">Key concepts</h4>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Accumulation phase</strong> &mdash; The years where
            you&rsquo;re saving and investing. The projection models portfolio
            growth across thousands of simulated return sequences (from
            Vanguard&rsquo;s 30-year forecasts).{" "}
            <NavLink href="/retirement/accumulation-methodology">
              Read the methodology
            </NavLink>
            .
          </li>
          <li>
            <strong>Decumulation phase</strong> &mdash; The withdrawal years
            after you retire. The engine models different withdrawal strategies
            (e.g. 4% rule, guardrails) across thousands of scenarios.{" "}
            <NavLink href="/retirement/decumulation-methodology">
              Read the methodology
            </NavLink>
            .
          </li>
          <li>
            <strong>Success rate</strong> &mdash; The percentage of simulated
            scenarios where your money lasted through retirement.
          </li>
          <li>
            <strong>Fan chart</strong> &mdash; A visual showing the range of
            possible portfolio trajectories (best case, median, worst case).
          </li>
          <li>
            <strong>Withdrawal comparison</strong> &mdash; Compare the
            withdrawal strategies side-by-side to find the right balance.
          </li>
          <li>
            <strong>Expense changes by year</strong> &mdash; Adjust expected
            retirement expenses to see how lifestyle changes affect outcomes.
          </li>
          <li>
            <strong>Budget profiles</strong> &mdash; Use different budget
            scenarios for the Retirement budget.
          </li>
        </ul>
      </ProseSection>

      {/* ── Tools ── */}
      <ProseSection title="Tools" icon={Wrench}>
        <p>
          The <NavLink href="/tools">Tools</NavLink> page is your what-if
          sandbox.
        </p>
        <h4 className="text-secondary font-semibold">Available tools</h4>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Relocation scenario</strong> &mdash; Compare two locations
            side-by-side. Model differences in cost of living, taxes, housing,
            and more. Run year-by-year projections to see the long-term
            financial impact.
          </li>
          <li>
            <strong>Large purchase planner</strong> &mdash; Model a major
            purchase (house, car, renovation). Enter the price, down payment,
            financing terms, and ongoing costs to see how it affects your
            overall financial plan.
          </li>
          <li>
            <strong>Sale proceeds</strong> &mdash; Calculate net proceeds from
            selling an asset after fees, taxes, and payoff amounts.
          </li>
        </ul>
      </ProseSection>

      {/* ━━ SYSTEM ━━ */}
      <h3 className="text-faint pt-2 text-xs font-semibold tracking-wider uppercase">
        System
      </h3>

      {/* ── Versions ── */}
      <ProseSection title="Versions" icon={Save}>
        <p>
          The <NavLink href="/versions">Versions</NavLink> page manages database
          versions &mdash; your safety net.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Create version</strong> &mdash; Save the current state of
            your data with a name and description. Useful before making
            significant changes.
          </li>
          <li>
            <strong>Restore</strong> &mdash; Roll back to any previous version.
            A confirmation dialog prevents accidental restores.
          </li>
          <li>
            <strong>Auto-backup</strong> &mdash; The app automatically creates
            versions on startup.
          </li>
          <li>
            <strong>Retention policy</strong> &mdash; Configure how long old
            versions are kept before automatic cleanup.
          </li>
          <li>
            <strong>Preview</strong> &mdash; Inspect the contents of a version
            before restoring.
          </li>
        </ul>
      </ProseSection>

      {/* ── Settings ── */}
      <ProseSection title="Settings" icon={Settings}>
        <p>
          The <NavLink href="/settings">Settings</NavLink> page is where you
          configure the app. It has multiple tabs:
        </p>
        <h4 className="text-secondary font-semibold">Tabs</h4>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>General</strong> &mdash; App-wide preferences, thresholds,
            and display settings. Import/export data.
          </li>
          <li>
            <strong>People</strong> &mdash; Add household members with birth
            dates. Each job&apos;s W-4 filing status (on the Paycheck page)
            drives paycheck withholding only. This year&apos;s tax return has
            its own filing status, set on the Taxes page; retirement years use
            the one on Profiles → Retirement.
          </li>
          <li>
            <strong>IRS Limits</strong> &mdash; Review and adjust annual
            contribution limits for 401(k), HSA, and IRA. Pre-populated with
            current-year values.
          </li>
          <li>
            <strong>Tax Brackets</strong> &mdash; View and edit federal/state
            tax brackets by filing status.
          </li>
          <li>
            <strong>Growth and glide paths</strong> &mdash; Growth rates (Money
            Guy&apos;s rule, or a typed table) and the three glide paths.
          </li>
          <li>
            <strong>Integrations</strong> &mdash; Connect YNAB or Actual Budget.
            Enter your API token or server URL, test the connection, and sync.
          </li>
        </ul>
        <h4 className="text-secondary font-semibold">Admin-only tabs</h4>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Auth</strong> &mdash; Manage user roles and permissions.
          </li>
          <li>
            <strong>RBAC</strong> &mdash; Configure permission groups and
            feature flags.
          </li>
          <li>
            <strong>Debug</strong> &mdash; View diagnostic information and logs.
          </li>
          <li>
            <strong>API</strong> &mdash; Browse the tRPC API endpoint reference.
          </li>
        </ul>
      </ProseSection>

      {/* ── Cross-cutting features ── */}
      <h3 className="text-faint pt-2 text-xs font-semibold tracking-wider uppercase">
        Features
      </h3>

      <ProseSection title="Profiles and Plans">
        <p>
          Each profile is its own world — Salary (pay, bonus, W-4, schedule),
          Contributions (what goes to each account, and whether it is also taken
          from bonus checks), Budget (spending) and Retirement (ages,
          assumptions). There&apos;s no default profile, only the active one of
          each kind, picked in the header.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Create and edit profiles</strong> on the{" "}
            <NavLink href="/profiles">Profiles</NavLink> page (Budget profiles
            on the <NavLink href="/budget">Budget</NavLink> page).
          </li>
          <li>
            <strong>Switch</strong> with the header&apos;s pickers — every page
            then uses that profile.
          </li>
          <li>
            <strong>A Plan</strong> saves a set of profiles (one of each kind).
            Applying a Plan makes its profiles the active ones for the whole
            household; change a picker and you&apos;re on an unsaved mix you can
            save as a new Plan or use to update the last one.
          </li>
          <li>
            <strong>What-If</strong> (Profiles page) is a sandbox: try changes
            without saving anything.
          </li>
        </ul>
      </ProseSection>

      <ProseSection title="Budget API Integration (YNAB / Actual Budget)">
        <p>
          Ledgr can optionally sync with <strong>YNAB</strong> (You Need A
          Budget) or <strong>Actual Budget</strong> to pull in real spending
          data.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Setup</strong> &mdash; Go to{" "}
            <SettingsLink tab="integrations" className={HELP_LINK} />. For YNAB,
            enter your personal access token. For Actual Budget, enter your
            server URL and password.
          </li>
          <li>
            <strong>What syncs</strong> &mdash; Budget categories, category
            balances, account balances, and transaction summaries.
          </li>
          <li>
            <strong>Data freshness</strong> &mdash; The sidebar shows the last
            sync time. Click the data freshness row to sync immediately, or
            enable auto-sync to refresh automatically when data becomes stale.
          </li>
          <li>
            <strong>Auto-sync settings</strong> &mdash; In{" "}
            <SettingsLink
              tab="integrations"
              section="syncBehavior"
              className={HELP_LINK}
            />
            , toggle auto-sync on/off and set the stale-data threshold (how many
            hours old data must be before it auto-syncs on page load). Default
            threshold is 4 hours.
          </li>
          <li>
            <strong>No API? No problem</strong> &mdash; Every feature works
            without a budget API. You can enter all data manually.
          </li>
        </ul>
      </ProseSection>

      <ProseSection title="Demo Mode">
        <p>
          Demo mode lets you explore Ledgr with sample data without needing to
          set up your own financial information.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Profiles</strong> &mdash; Choose from several pre-built
            financial scenarios (early retirement, single income, debt payoff,
            dual income family).
          </li>
          <li>
            <strong>Read-only</strong> &mdash; Demo mode data cannot be
            modified, so feel free to explore without worrying about breaking
            anything.
          </li>
          <li>
            <strong>Switch profiles</strong> &mdash; Use the sidebar&rsquo;s
            &ldquo;Switch Profile&rdquo; button to try different scenarios.
          </li>
        </ul>
      </ProseSection>

      {/* ── Tips ── */}
      <ProseSection title="Tips & Shortcuts">
        <ul className="ml-2 list-inside list-disc space-y-2">
          <li>
            <strong>Inline editing</strong> &mdash; On many pages, you can click
            a value to edit it directly without opening a form.
          </li>
          <li>
            <strong>Help tips</strong> &mdash; Look for small{" "}
            <span className="bg-surface-sunken border-default text-caption text-faint inline-flex h-4 w-4 items-center justify-center rounded-full border font-bold">
              ?
            </span>{" "}
            icons throughout the app. Hover over them for contextual
            explanations.
          </li>
          <li>
            <strong>Collapsible cards</strong> &mdash; Many cards can be
            collapsed by clicking their title to reduce clutter on busy pages.
          </li>
          <li>
            <strong>Error isolation</strong> &mdash; If one card or section
            fails to load, the rest of the page still works. Refresh the page or
            check Settings if something looks wrong.
          </li>
          <li>
            <strong>Versions before big changes</strong> &mdash; Visit{" "}
            <NavLink href="/versions">Versions</NavLink> and create a version
            before making significant data changes. You can always restore if
            something goes wrong.
          </li>
          <li>
            <strong>Keyboard navigation</strong> &mdash; The app includes a
            &ldquo;Skip to content&rdquo; link for accessibility. Collapsible
            sections support <Kbd>Enter</Kbd> and <Kbd>Space</Kbd> keys.
          </li>
        </ul>
      </ProseSection>
    </div>
  );
}
