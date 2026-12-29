/** Routing's bracket input after part of the year's draw is taken. */
import type { DecumulationSlot } from "../types/routing";
import { getAccountTypeConfig } from "../../../config/account-types";
import { sumBy } from "../../../utils/math";
import type { RouteBracketInfo } from "./types";

/** `info` for what's left of a year's draw once `drawn` is taken: its ordinary income stands
 *  beside the rest (in the bracket room and Social Security's provisional income), and what it
 *  took is gone from the Traditional a conversion can use and from the Roth IRA money that
 *  comes out tax-free. */
export function bracketInfoAfter(
  info: RouteBracketInfo,
  drawn: readonly DecumulationSlot[],
): RouteBracketInfo {
  const ordinary = sumBy(drawn, (s) => s.traditionalWithdrawal);
  // A locked HSA's draw is ordinary income, but an HSA can't be converted.
  const convertible = sumBy(
    drawn.filter((s) => getAccountTypeConfig(s.category).supportsRothSplit),
    (s) => s.traditionalWithdrawal,
  );
  // A workplace Roth's draw is part growth: it isn't in `rothBasisAvailable`.
  const rothIra = sumBy(
    drawn.filter(
      (s) => getAccountTypeConfig(s.category).rothOrderingRules !== "pro_rata",
    ),
    (s) => s.rothWithdrawal,
  );
  return {
    ...info,
    taxableSS: info.taxableSS + ordinary,
    ranking: {
      ...info.ranking,
      rothBasisAvailable: Math.max(
        0,
        info.ranking.rothBasisAvailable - rothIra,
      ),
    },
    ...(info.ssIncome && {
      ssIncome: {
        ...info.ssIncome,
        otherIncome: info.ssIncome.otherIncome + ordinary,
      },
    }),
    ...(info.magiBeforeThisDraw !== undefined && {
      magiBeforeThisDraw: info.magiBeforeThisDraw + ordinary,
    }),
    ...(info.conversionSource !== undefined && {
      conversionSource: Math.max(0, info.conversionSource - convertible),
    }),
  };
}
