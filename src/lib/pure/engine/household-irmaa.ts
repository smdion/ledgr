import { getIrmaaPartBCost } from "../../config/irmaa-tables";
import { roundToCents, sumBy } from "../../utils/math";
import type { EnginePerson } from "./types/engine-person";
import { checkIrmaa, type IrmaaInput } from "./irmaa-check";

/** Someone on the return, and the share of the year they pay the surcharge for. */
export type IrmaaPayer = Pick<EnginePerson, "medicarePartD"> & {
  share: number;
};

/** The household's IRMAA: each payer's share of `checkIrmaa`'s yearly cost, or of the tier's
 *  Part B part off Part D (20 CFR 418.1101(a)); a tier with no split charges them the whole
 *  surcharge, with a note. In cents when a share is part of a year. */
export function checkHouseholdIrmaa(
  input: Omit<IrmaaInput, "anyPayer"> & {
    people: readonly IrmaaPayer[];
  },
): ReturnType<typeof checkIrmaa> {
  const { people, ...rest } = input;
  const payers = people.filter((p) => p.share > 0);
  const perPerson = checkIrmaa({ ...rest, anyPayer: payers.length > 0 });
  const withoutPartD = payers.filter((p) => !p.medicarePartD).length;
  const partB =
    withoutPartD > 0 && perPerson.irmaaCost > 0 && rest.filingStatus
      ? getIrmaaPartBCost(
          rest.projectedMagi,
          rest.filingStatus,
          rest.irmaaBrackets,
        )
      : perPerson.irmaaCost;
  const warnings = [...perPerson.warnings];
  if (partB === null)
    warnings.push({
      kind: "irmaa-part-split-missing",
      magiYear: rest.magiTaxYear,
      people: withoutPartD,
    });
  const cost = sumBy(
    payers,
    (p) =>
      p.share *
      (p.medicarePartD ? perPerson.irmaaCost : (partB ?? perPerson.irmaaCost)),
  );
  const partYear = payers.some((p) => p.share < 1);
  return { irmaaCost: partYear ? roundToCents(cost) : cost, warnings };
}
