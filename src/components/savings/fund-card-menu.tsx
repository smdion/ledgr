import { useId, type ReactNode } from "react";
import type { Dispatch, SetStateAction } from "react";
import { isGoalMet } from "@/lib/pure/savings/savings-goal-met";
import { confirm } from "@/components/ui/confirm-dialog";
import {
  EMERGENCY_FUND_REFUSALS,
  SET_EMERGENCY_FUND_LABEL,
} from "@/lib/config/display-labels/emergency-fund-mark";
import { emergencyFundRefusal } from "@/lib/pure/savings/emergency-fund-mark";
import type { EmergencyFundMark } from "./use-emergency-fund-mark";
import type { GoalProjection, RawGoal } from "./types";

export function FundCardMenuItems({
  onLinkToApi,
  rawGoal,
  setShowMenu,
  onUnlinkFromApi,
  onGoalUpdate,
  projection,
  onGoalUpdateMulti,
  onConvertToBudgetItem,
  emergencyFundMark,
  savingsGoal,
  onDeleteGoal,
}: {
  onLinkToApi: ((goalId: number) => void) | undefined;
  rawGoal: RawGoal;
  setShowMenu: Dispatch<SetStateAction<boolean>>;
  onUnlinkFromApi: ((goalId: number) => void) | undefined;
  onGoalUpdate: (goalId: number, field: string, value: string) => void;
  projection: GoalProjection;
  onGoalUpdateMulti:
    | ((goalId: number, fields: Record<string, string | null>) => void)
    | undefined;
  onConvertToBudgetItem:
    ((goalId: number, name: string, goalMet: boolean) => void) | undefined;
  emergencyFundMark: EmergencyFundMark | undefined;
  savingsGoal: { current: number; target: number };
  onDeleteGoal: (params: { id: number }) => void;
}) {
  const id = useId();
  const refusal =
    emergencyFundMark && emergencyFundRefusal(rawGoal, emergencyFundMark.funds);
  const item = (
    label: ReactNode,
    tone: string,
    onSelect: () => void,
    disabledBy?: string,
  ) => (
    <button
      disabled={disabledBy !== undefined}
      aria-describedby={disabledBy}
      onClick={(e) => {
        e.stopPropagation();
        setShowMenu(false);
        onSelect();
      }}
      className={`${tone} hover:bg-surface-elevated block w-full px-3 py-1 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {label}
    </button>
  );
  const convert = async (
    onConvert: NonNullable<typeof onConvertToBudgetItem>,
  ) => {
    const goalMet = isGoalMet({
      targetMode: rawGoal.targetMode,
      target: savingsGoal.target,
      current: savingsGoal.current,
    });
    if (
      await confirm(
        `${goalMet ? `"${projection.name}" has met its goal. ` : ""}Convert "${projection.name}" to a budget item? Its monthly funding carries over. This will delete the sinking fund and its history.`,
      )
    )
      onConvert(rawGoal.id, projection.name, goalMet);
  };
  return (
    <>
      {onLinkToApi &&
        item(
          rawGoal.isApiSyncEnabled ? "Relink API" : "Link to API",
          "text-blue-600",
          () => onLinkToApi(rawGoal.id),
        )}
      {onUnlinkFromApi &&
        rawGoal.isApiSyncEnabled &&
        item("Unlink API", "text-faint", () => onUnlinkFromApi(rawGoal.id))}
      {rawGoal.targetMode !== "fixed" &&
        item("Set Fixed Target", "text-secondary", () =>
          onGoalUpdate(projection.goalId, "targetMode", "fixed"),
        )}
      {rawGoal.targetMode !== "ongoing" &&
        item("Set Ongoing", "text-secondary", () => {
          if (onGoalUpdateMulti)
            onGoalUpdateMulti(projection.goalId, {
              targetMode: "ongoing",
              targetAmount: null,
              targetDate: null,
            });
          else onGoalUpdate(projection.goalId, "targetMode", "ongoing");
        })}
      {rawGoal.targetMode !== "bucket" &&
        onGoalUpdateMulti &&
        item("Set as Bucket", "text-secondary", () =>
          onGoalUpdateMulti(projection.goalId, {
            targetMode: "bucket",
            targetAmount: null,
            targetDate: null,
            monthlyContribution: "0",
            allocationPercent: null,
          }),
        )}
      {emergencyFundMark &&
        item(
          SET_EMERGENCY_FUND_LABEL,
          "text-secondary",
          () => emergencyFundMark.onSet(rawGoal),
          refusal ? id : undefined,
        )}
      {refusal && (
        <p id={id} className="text-caption text-muted w-48 px-3 pb-1">
          {EMERGENCY_FUND_REFUSALS[refusal]}
        </p>
      )}
      {onConvertToBudgetItem &&
        item("→ Budget Item", "text-amber-600", () =>
          convert(onConvertToBudgetItem),
        )}
      {item("Delete Fund", "text-red-600", async () => {
        if (await confirm(`Delete "${projection.name}"?`))
          onDeleteGoal({ id: rawGoal.id });
      })}
    </>
  );
}
