"use client";

import Link from "next/link";
import { ProseSection } from "@/components/ui/prose-section";
import { SettingsLink } from "@/components/ui/settings-link";
import { DEMO_PROFILE_SLUGS } from "@/lib/demo/slugs";
import {
  DEFAULT_AUTO_VERSION_SCHEDULE,
  DEFAULT_SYNC_STALE_HOURS,
} from "@/lib/config/app-setting-defaults";
import { formatList } from "@/lib/utils/format-list";
import { navStructure } from "@/components/layout/sidebar";

/** The sidebar's groups, by name, in its order. */
const NAV_GROUPS = navStructure.flatMap((entry) =>
  "items" in entry ? [entry.label] : [],
);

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
          into one place so you can see your full financial picture and try
          what-ifs on your own server.
        </p>
        <p>Click any section below to learn how that part of the app works.</p>
      </div>

      {/* ── Getting started ── */}
      <ProseSection title="Getting Started" defaultOpen>
        <p>
          When you first log in, the <strong>Onboarding Wizard</strong> sets
          Ledgr up. These steps fill in the rest:
        </p>
        <ol className="ml-2 list-inside list-decimal space-y-1">
          <li>
            <strong>Add people</strong> &mdash; Create household members in{" "}
            <SettingsLink
              tab="general"
              section="people"
              className={HELP_LINK}
            />
            . Each person gets their own pay, withholding and contribution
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
          Once these basics are in place, the Dashboard&apos;s Basic view
          answers the main questions. Its Advanced view has every card, and your
          browser remembers which one you picked. You can always refine things
          later &mdash; every page works independently.
        </p>
      </ProseSection>

      {/* ── Navigation ── */}
      <ProseSection title="Navigation & Layout">
        <p>
          The app is organized into a <strong>sidebar</strong> on the left with{" "}
          {NAV_GROUPS.length} groups: {formatList(NAV_GROUPS)}, plus the{" "}
          {navStructure[0]?.label} at the top and Help at the bottom.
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
            then reads that profile.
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
            Hover the row for a breakdown by data type.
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
            threshold is {DEFAULT_SYNC_STALE_HOURS} hours.
          </li>
          <li>
            <strong>No API? No problem</strong> &mdash; Every feature works
            without a budget API. You can enter all data manually.
          </li>
        </ul>
      </ProseSection>

      <ProseSection title="Demo Mode">
        <p>
          The demo runs on its own server, never inside your own Ledgr. It lets
          you explore Ledgr with sample data, without entering yours.
        </p>
        <ul className="ml-2 list-inside list-disc space-y-1">
          <li>
            <strong>Profiles</strong> &mdash; Pick one of{" "}
            {DEMO_PROFILE_SLUGS.length} sample households.
          </li>
          <li>
            <strong>Read-only</strong> &mdash; Demo mode data cannot be
            modified, so feel free to explore without worrying about breaking
            anything.
          </li>
          <li>
            <strong>Switch profiles</strong> &mdash; Use the sidebar&rsquo;s
            &ldquo;Switch Profile&rdquo; button to try another household.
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
            before big data changes; you can restore it later. Ledgr also makes
            versions on the schedule set there: {DEFAULT_AUTO_VERSION_SCHEDULE}{" "}
            unless you pick another.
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
