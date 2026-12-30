"use client";

import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { NET_WORTH_TIPS } from "@/lib/config/display-labels/net-worth";
import { LocationPie } from "@/components/charts/location-pie";
import { netWorthLocation } from "@/lib/pure/net-worth/net-worth";
import { CHART_COLORS } from "@/lib/utils/colors";

export function NetWorthLocationPie({
  yearLabel,
  ...balances
}: Parameters<typeof netWorthLocation>[0] & { yearLabel?: number }) {
  const at = netWorthLocation(balances);
  const data = [
    {
      name: "Investments",
      value: at.investments,
      color: CHART_COLORS.piPortfolio,
    },
    {
      name: "Home equity",
      value: at.homeEquity,
      color: CHART_COLORS.piHouse,
    },
    { name: "Cash", value: at.cash, color: CHART_COLORS.piCash },
    {
      name: "Other Assets",
      value: at.otherAssets,
      color: CHART_COLORS.piOther,
    },
    { name: "Other debts", value: at.otherDebts, color: CHART_COLORS.piOther },
  ].filter((d) => d.value !== 0);

  return (
    <Card
      title={
        <>
          Net Worth Location <HelpTip text={NET_WORTH_TIPS.locationPie} />
        </>
      }
      subtitle={yearLabel != null ? `${yearLabel} data` : undefined}
    >
      <LocationPie
        label="Net worth location"
        data={data}
        total={at.netWorth > 0 ? at.netWorth : null}
      />
    </Card>
  );
}
