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
          across tax-advantaged accounts (401k, IRA, HSA) and brokerage, applies
          employer matches, and grows all balances by the simulated return for
          that year.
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
            <strong>Target contribution</strong> — the contributions entered for
            the year. With none entered, your contribution rate (e.g. 25%)
            applied to gross salary. In year 0, contributions are pro-rated to
            the remaining months in the calendar year.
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
          it, with its own Roth share, and stops at its IRS limit. Only when no
          contributions are entered does one of these two rules split the target
          contribution instead.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Waterfall</strong> — fills accounts in a configured priority
            order (e.g. 401k → HSA → IRA → brokerage). Each account fills to its
            IRS or artificial cap before overflow moves to the next. Brokerage
            is always the unlimited catch-all at the end.
          </li>
          <li>
            <strong>Percentage</strong> — splits contributions by fixed
            percentages across accounts (e.g. 60% to 401k, 20% to IRA, 20% to
            brokerage). If a percentage requests more than the IRS limit allows,
            the excess redistributes proportionally to the remaining accounts.
          </li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">
          Tax splits (Roth vs Traditional)
        </h4>
        <p>
          For accounts that support both Roth and Traditional contributions
          (401k, 403b, IRA), you configure a <strong>Roth fraction</strong> —
          the percentage of employee contributions that go to the Roth side. For
          example, a 0.7 Roth fraction on a 401k means 70% of that 401k&apos;s
          contributions are Roth and 30% are Traditional. HSA contributions are
          always pre-tax, and brokerage contributions are always after-tax.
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
                  Fraction of gross salary to save for retirement (e.g. 0.25 =
                  25%) — Portfolio-account savings come on top
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  routingMode
                </td>
                <td className="pr-3">Enum</td>
                <td>
                  &apos;waterfall&apos;, &apos;percentage&apos;, or
                  &apos;bracket_filling&apos;
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  accountOrder
                </td>
                <td className="pr-3">Array</td>
                <td>
                  Priority order for waterfall mode (e.g. [401k, hsa, ira,
                  brokerage])
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  accountSplits
                </td>
                <td className="pr-3">Record</td>
                <td>
                  Per-account percentages for percentage mode (must sum to 1.0)
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">taxSplits</td>
                <td className="pr-3">Record</td>
                <td>
                  Roth fraction per account type (e.g. {"{"}401k: 0.7, ira: 1.0
                  {"}"} = 70% Roth 401k, 100% Roth IRA)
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
            <strong>salaryGrowthRate</strong> — annual salary increase rate
            (e.g. 0.03 = 3%; null = follows inflation). In a two-person
            household each person&apos;s salary grows at their own rate.
          </li>
          <li>
            <strong>salaryCap</strong> — the most pay grows to, in today&apos;s
            dollars: it rises each year with inflation (null = no cap)
          </li>
          <li>
            <strong>limitGrowthRate</strong> — annual IRS limit inflation rate
            (used to project future 401k/IRA/HSA limits)
          </li>
          <li>
            <strong>catchupAge</strong> — age at which catch-up contributions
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
          A change by year sets any accumulation setting starting at a specific
          calendar year. It <strong>carries forward</strong>: once set, a field
          keeps that value until a later change sets it again. Each field is
          independent — changing
          <code className="text-label bg-surface-elevated rounded px-1">
            contributionRate
          </code>{" "}
          in 2030 does not affect the{" "}
          <code className="text-label bg-surface-elevated rounded px-1">
            taxSplits
          </code>{" "}
          from a 2028 change.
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
                <td className="text-label py-1.5 pr-3 font-mono">
                  routingMode
                </td>
                <td>Switch routing mode (waterfall ↔ percentage)</td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  accountOrder
                </td>
                <td>New waterfall priority order</td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  accountSplits
                </td>
                <td>New percentage splits (merged with existing)</td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">taxSplits</td>
                <td>New Roth fractions (merged with existing)</td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  accountCaps
                </td>
                <td>
                  Artificial dollar caps below IRS limits per account. Set null
                  to remove a cap.
                </td>
              </tr>
              <tr>
                <td className="text-label py-1.5 pr-3 font-mono">
                  taxTypeCaps
                </td>
                <td>
                  Cross-account caps on total Roth or Traditional contributions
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
          Year 2030: taxSplits → {"{"}401k: 0.0{"}"} (switch 401k to 100%
          Traditional)
          <br />
          Year 2033: reset → true (revert everything to defaults)
        </p>
        <p className="text-faint mt-1 text-xs">
          In this example, 2028-2029 save at most 20% of pay for retirement,
          with the original tax splits. In 2030-2032 the 20% cap still holds
          (sticky) but 401k is 100% Traditional. From 2033 onward, everything
          reverts to whatever your page-level defaults are.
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
          contributions entered, the rate is what the plan saves, not a cap.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">Overflow handling</h4>
        <p>
          A contribution you entered stops at its IRS limit, and only an
          artificial cap sends the rest to brokerage. When a target contribution
          is split instead, what an account can&apos;t take (the lesser of its
          IRS limit and any artificial cap) goes to the next account in
          waterfall mode, or is shared in proportion in percentage mode.
          Brokerage takes what is left. Overflow stays in its parent category:
          Retirement overflow goes to a Retirement brokerage (a projected $0 one
          if there is none). Portfolio savings — the Brokerage page&apos;s
          contributions, yearly increase and lump sums — stay in Portfolio
          accounts.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Cross-account tax-type caps
        </h4>
        <p>
          Tax-type caps limit total Roth or Traditional contributions across all
          accounts in a year. For example, setting a Roth cap of $15,000 means
          the combined Roth contributions across 401k + IRA can&apos;t exceed
          $15,000 — any excess converts to Traditional within the same account.
          These caps are checked during routing and can be changed for any year.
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
