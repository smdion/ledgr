/** The decumulation year's RMD owed by each owner, and each RMD enforced on a
 *  draw: on none before routing, then on the routed draw. */
import { roundToCents, safeDivide } from "../../../utils/math";
import { isRetirementMoney } from "../../../config/account-types";
import { enforceOwnerRmds, enforceRmd } from "../rmd-enforcement";
import type { DecumulationSlot } from "../types/routing";
import type { IndividualAccountInput } from "../../accounts/account-balances.types";
import { rmdIncomeByOwner } from "./decumulation-income";
import { ownerPriorYearEndTrad, ownerRmdParts } from "./helpers";
import type {
  DecumulationSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** Each owner's RMD owed this year, and the draw routing takes first for it. */
export function yearRmds(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: DecumulationSetup,
) {
  const owed = rmdIncomeByOwner(ctx, state, setup.year);
  return { owed, ...yearRmdFloor(ctx, state, setup, owed) };
}

/** Each RMD enforced on `draw` (rmd-enforcement.ts), its slots mutated. */
export function enforceYearRmds(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: Pick<DecumulationSetup, "age" | "nonRetirement">,
  draw: {
    slots: DecumulationSlot[];
    totalTraditionalWithdrawal: number;
    totalWithdrawal: number;
  },
  owed: ReturnType<typeof rmdIncomeByOwner>,
) {
  const { rmdStartAge, indKey } = ctx;
  const { priorYearEndTradBalance, accountBalance, indBalance } = state;
  const { age, nonRetirement } = setup;
  const { slots, totalTraditionalWithdrawal, totalWithdrawal } = draw;
  const { year, perOwnerRmd, rmdByPerson } = owed;
  // Each owner's Retirement parts owe their share of the owner's RMD.
  const ownerRmd = perOwnerRmd
    ? enforceOwnerRmds({
        owners: (rmdByPerson ?? []).map(({ personId, personName, amount }) => ({
          personId,
          personName,
          required: roundToCents(
            Math.max(
              0,
              amount -
                portfolioRmdShare(ctx, state, { personId, amount }, year),
            ),
          ),
        })),
        primaryPersonId: ctx.primaryPersonId,
        slots,
        totalTraditionalWithdrawal,
        totalWithdrawal,
        accountBalance,
        // Only the parts that owe this year's RMD take its pins.
        indAccounts: (rmdByPerson ?? []).flatMap((p) =>
          ownerRmdParts(ctx, p.personId, year),
        ),
        indKey,
        indBalance,
        nonRetirement,
      })
    : null;
  const rmdResult =
    ownerRmd ??
    enforceRmd({
      age,
      rmdStartAge,
      priorYearEndTradBalance,
      slots,
      totalTraditionalWithdrawal,
      totalWithdrawal,
      accountBalance,
      nonRetirement,
    });
  return { ownerRmd, rmdResult };
}

/** The part of an owner's RMD their Portfolio-parented Traditional parts pay: the RMD × those
 *  parts' share of the owner's prior year-end Traditional balance, so each parent pays its own. */
export function portfolioRmdShare(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  owner: { personId: number; amount: number },
  year: number,
): number {
  const { personId } = owner;
  const all = ownerPriorYearEndTrad(ctx, state, personId, year);
  const parts = [ctx, state, personId, year, isPortfolio] as const;
  const portfolio = ownerPriorYearEndTrad(...parts);
  return roundToCents(owner.amount * safeDivide(portfolio, all));
}

/** A part held as Portfolio money. */
export const isPortfolio = (
  ia: Pick<IndividualAccountInput, "parentCategory">,
) => !isRetirementMoney(ia.parentCategory);

/** The year's RMDs as Traditional draws by category, before routing (the dollars that
 *  count toward the year's need first, UD-04), and each owner's pins on their parts. */
export function yearRmdFloor(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: Pick<DecumulationSetup, "age" | "nonRetirement">,
  owed: ReturnType<typeof rmdIncomeByOwner>,
) {
  const slots: DecumulationSlot[] = [];
  const none = { slots, totalTraditionalWithdrawal: 0, totalWithdrawal: 0 };
  const { ownerRmd } = enforceYearRmds(ctx, state, setup, none, owed);
  return { rmdFloor: slots, rmdPins: ownerRmd?.pins };
}
