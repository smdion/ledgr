import {
  getParentCategory,
  getDefaultTaxTreatment,
} from "@/lib/config/account-types";
import { SlidePanel } from "@/components/ui/slide-panel";
import { ContributionAccountForm } from "@/components/contributions/contrib-account-form";
import type { useWhatIfMakeReal } from "./use-what-if-make-real";

export function WhatIfMakeRealPanel({
  makeReal,
}: {
  makeReal: ReturnType<typeof useWhatIfMakeReal>;
}) {
  const { makeRealAddition, closeForm } = makeReal;
  return (
    <SlidePanel
      isOpen={makeRealAddition != null}
      onClose={closeForm}
      title="Make Real: Contribution Account"
    >
      {makeRealAddition && (
        <ContributionAccountForm
          initialValues={{
            personId: makeRealAddition.personId,
            accountType: makeRealAddition.accountType,
            parentCategory: getParentCategory(makeRealAddition.accountType),
            taxTreatment: getDefaultTaxTreatment(
              makeRealAddition.accountType,
            ) as "pre_tax" | "tax_free" | "after_tax" | "hsa",
          }}
          onSave={makeReal.saveAccountForm}
          onCancel={closeForm}
          isPending={makeReal.pendingId === makeRealAddition.localId}
        />
      )}
    </SlidePanel>
  );
}
