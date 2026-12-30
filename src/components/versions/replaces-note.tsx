/** The opening of a restore or import confirmation: what it replaces. */

import type { ReactNode } from "react";

/** "This will replace all current data …", with what stays (installation-rows.ts). */
export function ReplacesNote({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <p className={`text-muted text-sm ${className}`}>
      This will replace <strong>all current data</strong> (who can sign in stays
      as it is) {children}
    </p>
  );
}
