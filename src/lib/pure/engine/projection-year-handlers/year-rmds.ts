/** The decumulation year's RMD owed by each owner, and each RMD enforced on a
 *  draw: on none before routing, then on the routed draw. */
import { enforceOwnerRmds, enforceRmd } from "../rmd-enforcement";
import type { DecumulationSlot } from "../types/routing";
import { rmdIncomeByOwner } from "./decumulation-income";
import { ownerRmdParts } from "./helpers";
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
  const ownerRmd = perOwnerRmd
    ? enforceOwnerRmds({
        owners: (rmdByPerson ?? []).map(({ personId, personName, amount }) => ({
          personId,
          personName,
          required: amount,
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
