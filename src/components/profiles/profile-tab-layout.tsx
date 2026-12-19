"use client";

/**
 * The shell of a profile tab: a bar naming the profile on view, then the
 * profile list beside that profile's name and detail.
 */

import type { ReactNode } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import {
  QueryBoundary,
  type QueryBoundaryProps,
} from "@/components/ui/query-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileViewingBadge } from "@/components/budget/profile-viewing-badge";
import { formatCurrency } from "@/lib/utils/format";

type ProfileTabLayoutProps = {
  /** The profile on view. Undefined while a new one is made or none is
   *  picked: an empty space holds the bar's height, and the name heading
   *  doesn't show. */
  profileName: string | undefined;
  /** Shown beside the name; leave it out where the detail edits it. */
  description?: string | null;
  activeProfileName: string | null | undefined;
  isViewingNonActive: boolean;
  /** Leave out for a reader who can't activate a profile. */
  onActivate?: () => void;
  /** The profile's own figures or settings, in the bar. */
  figures?: ReactNode;
  /** The bar's "?" tip: what its figures count. */
  help: string;
  list: ReactNode;
  children: ReactNode;
};

export function ProfileTabLayout({
  profileName,
  description,
  activeProfileName,
  isViewingNonActive,
  onActivate,
  figures,
  help,
  list,
  children,
}: ProfileTabLayoutProps) {
  return (
    <div>
      {profileName === undefined ? (
        <div className="mb-4 h-11" aria-hidden />
      ) : (
        <div className="bg-surface-sunken mb-4 flex items-center justify-between rounded-lg px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <ProfileViewingBadge
              profileName={profileName}
              activeProfileName={activeProfileName}
              isViewingNonActive={isViewingNonActive}
              onActivate={onActivate}
            />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              {figures}
            </div>
          </div>
          <HelpTip text={help} />
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[240px_1fr]">
        {list}
        <div className="@container min-w-0 overflow-x-auto md:border-l md:pl-4">
          {profileName !== undefined && (
            <div className="mb-4 flex items-center gap-2">
              <h3 className="text-primary text-sm font-semibold">
                {profileName}
              </h3>
              {description && (
                <span className="text-caption text-faint">— {description}</span>
              )}
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

/** The tab while its profiles load, or when the load failed. */
export function ProfileTabPending({
  query,
  what,
}: Pick<QueryBoundaryProps, "query" | "what">) {
  return (
    <QueryBoundary
      query={query}
      what={what}
      fallback={
        <div className="space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-40" />
        </div>
      }
    />
  );
}

/** One yearly amount in the bar. */
export function ProfileBarAmount({
  label,
  amount,
}: {
  label: string;
  amount: number;
}) {
  return (
    <div>
      <span className="text-faint">{label} </span>
      <span className="text-secondary font-semibold">
        {formatCurrency(amount)}
        <span className="text-faint font-normal">/yr</span>
      </span>
    </div>
  );
}
