"use client";

import { useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { CardBoundary } from "@/components/dashboard/utils";
import { HouseholdIncomeCard } from "@/components/dashboard/household-income-card";
import { SavingsGoalsCard } from "@/components/dashboard/savings-goals-card";
import { RetirementCard } from "@/components/dashboard/retirement-card";
import { NetWorthCard } from "@/components/dashboard/net-worth-card";
import { LinkedBalanceCard } from "@/components/dashboard/linked-balance-card";
import { ContributionsCard } from "@/components/dashboard/contributions-card";
import { FinancialCheckupCard } from "@/components/dashboard/financial-checkup-card";
import { LivingCostsCard } from "@/components/dashboard/living-costs-card";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { trpc } from "@/lib/trpc";
import { canTakeStep, isAdmin, useUser } from "@/lib/context/user-context";
import { Callout } from "@/components/ui/callout";
import { remedyText } from "@/lib/config/display-labels/remedy";
import { FINISH_SETUP } from "@/lib/config/display-labels/dashboard";

/**
 * Dashboard client content: onboarding wizard, scenario context and each
 * Card's queries; page.tsx is the server component that prefetches.
 */
export function DashboardContent({
  demoAvailable = false,
}: {
  /** Whether this server can open the demo, for setup's Welcome step. */
  demoAvailable?: boolean;
}) {
  const utils = trpc.useUtils();
  const { data: onboarding } = trpc.settings.getOnboardingStatus.useQuery();
  // Every setup step saves admin-only, so only an admin sees the wizard.
  const user = useUser();
  // Setup reads as complete once a person is saved, before the wizard shows its answer.
  const [showingSetup, setShowingSetup] = useState(false);
  const setupUnfinished =
    showingSetup || (onboarding !== undefined && !onboarding.complete);

  return (
    <div>
      {setupUnfinished &&
        (isAdmin(user) ? (
          <OnboardingWizard
            demoAvailable={demoAvailable}
            onSaveStart={() => setShowingSetup(true)}
            onComplete={async () => {
              await utils.settings.invalidate();
              setShowingSetup(false);
            }}
          />
        ) : (
          <Callout tone="info" className="mb-3">
            {remedyText(FINISH_SETUP, canTakeStep(user))}
          </Callout>
        ))}
      <PageHeader title="Dashboard" subtitle="Financial overview" />

      {/* Primary metrics row. Each card holds its `held` part's loaded
          height while it loads, so a late card doesn't push the rows below
          it down. */}
      <div className="mb-3 grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-3">
        <CardBoundary title="Net Worth" held="dashboardTopRow">
          <NetWorthCard />
        </CardBoundary>
        <CardBoundary title="Current Balances" held="dashboardTopRow">
          <LinkedBalanceCard />
        </CardBoundary>
        <CardBoundary title="Household Income" held="dashboardTopRow">
          <HouseholdIncomeCard />
        </CardBoundary>
        <CardBoundary title="Financial Checkup" held="dashboardTopRow">
          <FinancialCheckupCard />
        </CardBoundary>
      </div>

      {/* This year's money: the goals savings fund, the budget and
          spending, and what's going into savings */}
      <div className="mb-3 grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] gap-3">
        <CardBoundary title="Savings Goals" held="dashboardSavingsGoals">
          <SavingsGoalsCard />
        </CardBoundary>
        <CardBoundary title="Budget & Spending" held="dashboardLivingCosts">
          <LivingCostsCard />
        </CardBoundary>
        <CardBoundary title="Contributions" held="dashboardContributions">
          <ContributionsCard />
        </CardBoundary>
      </div>

      {/* Retirement outlook, with its benchmarks */}
      <div className="grid gap-3">
        <CardBoundary title="Retirement" held="dashboardRetirement">
          <RetirementCard />
        </CardBoundary>
      </div>
    </div>
  );
}
