"use client";

/**
 * Settings → Reference Data: how tax data updates work, whether this
 * install's tax data is current, and the carried-forward figures to check
 * (lib/pure/tax/data-status.ts; server: settings.taxData).
 */
import { useState } from "react";
import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { DisclosureButton } from "@/components/ui/disclosure-button";
import { FormError } from "@/components/ui/form-error";
import { TextAction } from "@/components/ui/text-action";

/** A figure's value as the IRS limits show it. */
function showValue(v: number | null, format: string): string {
  if (v === null) return "—";
  if (format === "percent") return formatPercent(v, 2);
  if (format === "year") return String(v);
  return formatCurrency(v, 0);
}

/** A waiting community update: what it changes, Approve / Dismiss. */
function CommunityUpdate({ admin }: { admin: boolean }) {
  const utils = trpc.useUtils();
  const { data: sync } = trpc.settings.taxDataSync.getStatus.useQuery();
  const [open, setOpen] = useState(false);
  const { data: preview, error } =
    trpc.settings.taxDataSync.computePreview.useQuery(undefined, {
      enabled: open && !!sync?.pending,
    });
  const done = () => {
    utils.settings.invalidate();
    utils.projection.invalidate();
    setOpen(false);
  };
  const approve = trpc.settings.taxDataSync.approve.useMutation({
    onSuccess: done,
  });
  const dismiss = trpc.settings.taxDataSync.dismiss.useMutation({
    onSuccess: done,
  });
  if (!sync?.pending) return null;
  const version = sync.pending.dataVersion;

  return (
    <Callout tone="info">
      <DisclosureButton
        open={open}
        onToggle={() => setOpen(!open)}
        className="hover:underline"
      >
        Tax data update available — review the new figures
      </DisclosureButton>
      {open && (
        <div className="mt-2 space-y-2">
          <FormError error={error} />
          {preview && (
            <>
              <p className="text-caption">
                Published and signed by the Ledgr project. These figures change;
                figures you&apos;ve changed aren&apos;t included and stay as
                they are.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left">
                      <th className="py-1 pr-2 font-medium">Year</th>
                      <th className="py-1 pr-2 font-medium">Figure</th>
                      <th className="py-1 pr-2 text-right font-medium">Now</th>
                      <th className="py-1 pr-2 text-right font-medium">New</th>
                      <th className="py-1 font-medium">Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.changes.map((c) => (
                      <tr
                        key={`${c.section}|${c.year}|${c.figure}`}
                        className="border-t border-blue-200/60"
                      >
                        <td className="py-1 pr-2">{c.year}</td>
                        <td className="py-1 pr-2">
                          <span className="text-faint">{c.section} · </span>
                          {c.figure}
                        </td>
                        <td className="py-1 pr-2 text-right">
                          {c.format === "table"
                            ? c.kind === "insert"
                              ? "—"
                              : "current table"
                            : showValue(c.from, c.format)}
                        </td>
                        <td className="py-1 pr-2 text-right font-medium">
                          {c.format === "table"
                            ? c.kind === "insert"
                              ? "added"
                              : "updated"
                            : showValue(c.to, c.format)}
                        </td>
                        <td className="text-faint py-1">{c.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {admin ? (
                <div className="flex items-center gap-3">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      approve.mutate({
                        dataVersion: version,
                        diffHash: preview.diffHash,
                      })
                    }
                    disabled={approve.isPending}
                  >
                    {approve.isPending
                      ? "Applying..."
                      : `Apply ${preview.changes.length} change${preview.changes.length === 1 ? "" : "s"}`}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => dismiss.mutate({ dataVersion: version })}
                    disabled={dismiss.isPending}
                  >
                    Dismiss
                  </Button>
                  <FormError error={approve.error} />
                </div>
              ) : (
                <p className="text-caption">An admin can apply it.</p>
              )}
            </>
          )}
        </div>
      )}
    </Callout>
  );
}

function HowItWorks() {
  return (
    <details className="text-secondary text-sm">
      <summary className="cursor-pointer text-blue-600 hover:underline">
        How tax data updates work
      </summary>
      <div className="mt-2 space-y-2 text-xs leading-relaxed">
        <p>
          <strong>Where the figures come from.</strong> Every yearly figure
          Ledgr&apos;s tax math uses — IRS contribution limits and other yearly
          amounts, withholding tables (Publication 15-T), capital-gains and
          Medicare (IRMAA) brackets, ACA poverty levels — is taken from the
          published IRS, Social Security, Medicare and HHS notices. Ledgr keeps
          them in its tax-data file, each figure with its source.
        </p>
        <p>
          <strong>When they arrive.</strong> Each time Ledgr starts, it checks
          these tables against the tax-data file that came with this version: a
          new year is added, and a figure Ledgr corrected replaces the old one.
          New figures reach you by updating Ledgr.
        </p>
        <p>
          <strong>Your changes stay.</strong> A figure you change here is yours
          from then on — updates never overwrite it. If you changed one of
          Ledgr&apos;s figures, it shows Ledgr&apos;s default and{" "}
          <em>Reset to default</em> hands it back. Saving a figure without
          changing it doesn&apos;t make it yours.
        </p>
        <p>
          <strong>Planning ahead of the IRS.</strong> <em>+ Year</em> copies the
          latest figures forward so you can plan a year that isn&apos;t
          published yet. Those are <em>carried forward</em>: when a Ledgr update
          brings the real figures, they replace the carried ones automatically —
          unless you&apos;ve edited them. Confirm each one once you&apos;ve
          checked it.
        </p>
        <p>
          <strong>Between Ledgr updates.</strong> With{" "}
          <Link
            href="/settings?tab=integrations&section=taxData"
            className="text-blue-600 hover:underline"
          >
            tax data updates
          </Link>{" "}
          on, Ledgr checks once a week for new figures the project has published
          and signed. You see exactly what would change, with each figure&apos;s
          source, and an admin approves it — the same rules apply: your own
          changes are never touched.
        </p>
        <p>
          <strong>A late year.</strong> Projections grow each table with
          inflation from the year it came from, so they stay sensible while a
          year is late. When figures are overdue, this page and the Data
          indicator in the sidebar say so.
        </p>
      </div>
    </details>
  );
}

export function TaxDataUpdates({ admin }: { admin: boolean }) {
  const utils = trpc.useUtils();
  const { data } = trpc.settings.taxData.getStatus.useQuery();
  const { data: sync } = trpc.settings.taxDataSync.getStatus.useQuery();
  const confirm = trpc.settings.taxData.confirm.useMutation({
    onSuccess: () => utils.settings.taxData.getStatus.invalidate(),
  });
  const [showCarried, setShowCarried] = useState(false);

  const behind = data?.sections.filter((s) => s.behind) ?? [];
  const next = data?.sections.find((s) => s.upcoming);
  const carried = data?.carriedRows ?? [];

  return (
    <div className="mb-4 space-y-2">
      <HowItWorks />
      <CommunityUpdate admin={admin} />
      {behind.length > 0 ? (
        <Callout tone="warn">
          {behind[0]!.expectedYear} figures aren&apos;t in yet for{" "}
          {behind.map((s) => s.label.toLowerCase()).join(", ")} — Ledgr is using
          the newest year it has (
          {behind
            .map((s) => s.newestYear)
            .filter((y) => y !== null)
            .join(" / ") || "none"}
          ), grown with inflation. {behind[0]!.usually[0]!.toUpperCase()}
          {behind[0]!.usually.slice(1)}; a Ledgr update brings them in
          {sync && !sync.enabled && sync.offReason === "setting" && (
            <>
              {" "}
              — or turn on{" "}
              <Link
                href="/settings?tab=integrations&section=taxData"
                className="underline"
              >
                tax data updates
              </Link>{" "}
              to get them as soon as they&apos;re published
            </>
          )}
          .
        </Callout>
      ) : next?.upcoming ? (
        <p className="text-faint text-xs">
          Tax data is current. Next: {next.upcoming.year} figures —{" "}
          {next.usually}.
        </p>
      ) : null}
      {carried.length > 0 && (
        <Callout tone="info">
          <DisclosureButton
            open={showCarried}
            onToggle={() => setShowCarried(!showCarried)}
            className="hover:underline"
          >
            {carried.length} carried-forward figure
            {carried.length === 1 ? "" : "s"} to check
          </DisclosureButton>
          {showCarried && (
            <>
              <p className="text-caption mt-1">
                Copied from an earlier year. Check each against the published
                figure, then confirm it — or edit it in its section. A Ledgr
                update with the real figures replaces any you haven&apos;t
                edited.
              </p>
              <ul className="mt-2 space-y-1">
                {carried.map((c) => (
                  <li
                    key={`${c.table}:${c.id}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span>
                      {c.taxYear} · {c.name}
                    </span>
                    {admin && (
                      <TextAction
                        tone="link"
                        onClick={() =>
                          confirm.mutate({ table: c.table, id: c.id })
                        }
                      >
                        Confirm
                      </TextAction>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Callout>
      )}
    </div>
  );
}
