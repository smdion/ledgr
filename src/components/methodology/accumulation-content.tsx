"use client";

import { ProseSection } from "@/components/ui/prose-section";
import { MethodologyTableHead } from "./methodology-table";

export function AccumulationMethodologyContent() {
  return (
    <div className="space-y-6">
      <p className="text-muted text-sm">
        How the accumulation engine routes contributions across accounts, grows
        balances, and applies your changes by year during working years.
      </p>

      <ProseSection title="How It Works" defaultOpen>
        <p>
          The accumulation engine models your <strong>working years</strong> —
          from your current age to retirement. Each year it computes your
          salary, determines how much you contribute, routes those contributions
          across tax-advantaged accounts (401(k), IRA, HSA) and brokerage,
          applies employer matches, and grows all balances by the simulated
          return for that year.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          What it computes each year
        </h4>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            <strong>Salary</strong> — grows by your configured salary growth
            rate, capped at the salary ceiling if set. Per-person salaries are
            tracked independently for joint households.
          </li>
          <li>
            <strong>Contributions</strong> — the amounts entered for the year.
            With none entered, nothing is saved from pay. In year 0,
            contributions are pro-rated to the remaining months in the calendar
            year.
          </li>
          <li>
            <strong>IRS limit growth</strong> — each account&apos;s IRS
            contribution limit grows by the IRS limit growth rate. Catch-up
            contributions apply at age 50+, with SECURE 2.0 super catch-up for
            ages 60-63.
          </li>
          <li>
            <strong>Contribution routing</strong> — money goes to each account
            as you entered it (see below), up to its IRS limit. What is over the
            limit isn&apos;t saved: it stays in pay.
          </li>
          <li>
            <strong>Employer match</strong> — applied per account and grows with
            salary. Always goes to the traditional (pre-tax) side.
          </li>
          <li>
            <strong>Balance growth</strong> — all account balances grow by the
            year&apos;s simulated return (deterministic or simulation sampled).
          </li>
        </ol>

        <h4 className="text-secondary mt-4 font-semibold">
          Contribution routing
        </h4>
        <p>
          Each account takes the dollar amount or share of salary entered for
          it, with its own Roth share, and stops at its IRS limit.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Tax splits (Roth vs Traditional)
        </h4>
        <p>
          For accounts that support both Roth and Traditional contributions
          (401(k), 403(b), IRA), you configure a <strong>Roth fraction</strong>{" "}
          — the percentage of employee contributions that go to the Roth side.
          For example, a 0.7 Roth fraction on a 401(k) means 70% of that
          401(k)&apos;s contributions are Roth and 30% are Traditional. HSA
          contributions are always pre-tax, and brokerage contributions are
          always after-tax.
        </p>
      </ProseSection>

      <ProseSection title="Defaults">
        <p>
          These are the page-level defaults that apply every year unless a
          change by year sets something else. They are loaded from your saved
          settings in the database.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={["Setting", "Type", "Description"]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  contributionRate
                </td>
                <td className="pr-3">Decimal</td>
                <td>
                  What your entered retirement contributions come to, as a
                  fraction of gross salary (e.g. 0.25 = 25%). It doesn&apos;t
                  set what is saved
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">taxSplits</td>
                <td className="pr-3">Record</td>
                <td>
                  Roth fraction per account type in the first projection year
                  (e.g. {"{"}401k: 0.7, ira: 1.0{"}"} = 70% Roth 401(k), 100%
                  Roth IRA). Later years use each contribution&apos;s own Roth
                  share
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h4 className="text-secondary mt-4 font-semibold">
          Additional engine inputs
        </h4>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>salaryGrowthRateByPerson</strong> — annual salary increase
            rate (e.g. 0.03 = 3%; null = follows inflation). In a two-person
            household each person&apos;s salary grows at their own rate.
          </li>
          <li>
            <strong>salaryCap</strong> — the most pay grows to, in today&apos;s
            dollars: it rises each year with inflation (null = no cap)
          </li>
          <li>
            <strong>limitGrowthRate</strong> — annual IRS limit inflation rate
            (used to project future 401(k)/IRA/HSA limits)
          </li>
          <li>
            <strong>catch-up age</strong> — age at which catch-up contributions
            begin (50 for most accounts)
          </li>
          <li>
            <strong>brokerageRamp</strong> — optional additional annual
            brokerage contribution that increases each year
          </li>
        </ul>
      </ProseSection>

      <ProseSection title="Changes by year (carry forward)">
        <p>
          A change by year starts at a specific calendar year. It{" "}
          <strong>carries forward</strong>: once set, a field keeps that value
          until a later change sets it again.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Fields you can change
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead headers={["Field", "Effect"]} />
            <tbody className="divide-y">
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  contributionRate
                </td>
                <td>
                  Retirement contribution cap from this year onward: the most of
                  pay that goes to retirement accounts
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">reset</td>
                <td>
                  When true, ALL fields revert to page-level defaults from this
                  year onward
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h4 className="text-secondary mt-4 font-semibold">Example</h4>
        <p className="bg-surface-sunken rounded border p-3 font-mono text-xs leading-relaxed">
          Year 2028: contributionRate → 0.20 (hold retirement savings to 20%)
          <br />
          Year 2033: reset → true (revert everything to defaults)
        </p>
        <p className="text-faint mt-1 text-xs">
          In this example, 2028-2032 save at most 20% of pay for retirement.
          From 2033 onward, everything reverts to whatever your page-level
          defaults are.
        </p>
      </ProseSection>

      <ProseSection title="Technical Details">
        <h4 className="text-secondary font-semibold">
          Year 0 special handling
        </h4>
        <p>
          The first projection year is pro-rated based on the current month. If
          the projection starts in March, year 0 contributions are multiplied by
          10/12 (remaining months). If you have real payroll data, the engine
          uses your actual year-to-date contributions instead of projecting.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">IRS limit growth</h4>
        <p>
          Each account&apos;s IRS limit scales by{" "}
          <code className="text-label bg-surface-elevated rounded px-1">
            (1 + limitGrowthRate)^year
          </code>{" "}
          each year. Catch-up contributions apply at age 50+ for most account
          types. SECURE 2.0 super catch-up (ages 60-63) replaces the regular
          catch-up amount with a higher limit.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Retirement contribution cap
        </h4>
        <p>
          Each projected year saves the contributions entered for it. A
          retirement contribution cap, set for a year in the Changes by year
          panel, holds the household&apos;s own contributions to retirement
          accounts to{" "}
          <code className="text-label bg-surface-elevated rounded px-1">
            salary × contributionRate
          </code>{" "}
          from that year on. The first projection year follows the paychecks,
          not the cap. Employer money and savings into Portfolio accounts
          don&apos;t count and are never scaled. For example, a household that
          contributes $81k to retirement accounts on a $280k salary saves ~29%.
          A cap of 20% holds it to $56k; a cap of 35% changes nothing.
        </p>
        <p className="mt-1.5">
          When those contributions come to more than the cap, each is scaled
          down proportionally to fit. Below the cap, saving follows the
          contributions entered, so a higher cap doesn&apos;t add any. With no
          contributions entered, nothing is saved from pay for retirement,
          whatever the cap.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Money over a limit
        </h4>
        <p>
          A contribution stops at its IRS limit, and the rest stays pay.
          Portfolio savings — the Brokerage page&apos;s contributions, yearly
          increase and lump sums — stay in Portfolio accounts.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Employer match tracking
        </h4>
        <p>
          Employer matches are computed per account category, grow
          proportionally with salary, and always go to the Traditional (pre-tax)
          side. Only an HSA&apos;s match counts toward its IRS limit, which
          leaves less room for yours. A match is never reduced. Match amounts
          are tracked separately from employee contributions for accurate
          reporting.
        </p>
      </ProseSection>
    </div>
  );
}
