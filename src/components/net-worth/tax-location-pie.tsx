"use client";

import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { NET_WORTH_TIPS } from "@/lib/config/display-labels/net-worth";
import { LocationPie } from "@/components/charts/location-pie";
import { TAX_PIE_COLORS, CHART_COLORS } from "@/lib/utils/colors";
import { taxTypeLabel } from "@/lib/config/display-labels";

export function TaxLocationPie({
  byTaxType,
  portfolioTotal,
}: {
  byTaxType: Map<string, number>;
  portfolioTotal: number;
}) {
  const data = useMemo(() => {
    return Array.from(byTaxType.entries())
      .filter(([, v]) => v > 0)
      .map(([type, value]) => ({
        name: taxTypeLabel(type),
        value,
        color: TAX_PIE_COLORS[type] ?? CHART_COLORS.piOther,
      }))
      .sort((a, b) => b.value - a.value);
  }, [byTaxType]);

  if (data.length === 0) return null;

  return (
    <Card
      title={
        <>
          Tax Location <HelpTip text={NET_WORTH_TIPS.taxLocationPie} />
        </>
      }
    >
      <LocationPie label="Tax location" data={data} total={portfolioTotal} />
    </Card>
  );
}
