/** A card's own money in a view. In Year to date it says when some of it is estimated or not
 *  recorded (lib/pure/contributions/money-so-far). */
import type { ReactNode } from "react";
import {
  ESTIMATED_MARK,
  PART_NOT_RECORDED_MARK,
} from "@/lib/config/display-labels/contributions";
import { NOT_RECORDED_LABEL } from "@/lib/config/display-labels/wealth";
import type { SoFarMarks } from "@/lib/pure/contributions/money-so-far";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";

type Card = { soFar: SoFarMarks };

/** Whether the view has no figure for the card: Year to date, and nothing says what is in. */
export const isNotRecorded = (card: Card, viewMode: ViewMode): boolean =>
  viewMode === "ytd" && card.soFar.notRecorded === "all";

export function SoFarMoney({
  card,
  viewMode,
  children,
}: {
  card: Card;
  viewMode: ViewMode;
  /** The amount. */
  children: ReactNode;
}) {
  if (viewMode !== "ytd") return children;
  if (isNotRecorded(card, viewMode))
    return <span className="text-faint font-normal">{NOT_RECORDED_LABEL}</span>;
  const marks = [
    card.soFar.isEstimated && ESTIMATED_MARK,
    card.soFar.notRecorded === "part" && PART_NOT_RECORDED_MARK,
  ].filter(Boolean);
  return (
    <>
      {children}
      {/* The space, not a margin, lets the marks wrap in a narrow column. */}
      {marks.length > 0 && (
        <>
          {" "}
          <span className="text-faint text-caption font-normal">
            {marks.join(", ")}
          </span>
        </>
      )}
    </>
  );
}
