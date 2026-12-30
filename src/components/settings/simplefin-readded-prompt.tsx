"use client";

/** A new unlinked SimpleFIN account that looks like a re-added
 *  institution's copy of an older one: the offer to merge it on its row, and
 *  the notice that it may be counted twice until then. */
import { trpc } from "@/lib/trpc";
import { mayCountTwice } from "@/lib/pure/sync/simplefin-reidentify";
import {
  READDED_NOTICE_SETTINGS_NEXT,
  readdedNotice,
} from "@/lib/config/display-labels/integrations";
import { settingsLocationLabel } from "@/lib/config/settings-sections";
import { Callout } from "@/components/ui/callout";
import { SettingsLink } from "@/components/ui/settings-link";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { confirmWithDiff } from "@/components/ui/confirm-dialog";
import { FormError } from "@/components/ui/form-error";
import { TextAction } from "@/components/ui/text-action";

/** Shown to everyone who sees the totals, not only who can merge. */
export function ReaddedAccountsNotice({
  where,
}: {
  where: "settings" | "dashboard";
}) {
  const { data } = trpc.simplefin.listReaddedAccounts.useQuery();
  const count = mayCountTwice(data ?? []);
  if (count === 0) return null;
  return (
    // On the card the box sits between plain lines; Settings spaces its own.
    <Callout tone="warn" className={where === "dashboard" ? "my-2" : ""}>
      {readdedNotice(count)}{" "}
      {where === "settings" ? (
        READDED_NOTICE_SETTINGS_NEXT
      ) : (
        <>
          See{" "}
          <SettingsLink
            tab="integrations"
            section="simplefin"
            className="underline"
          >
            {settingsLocationLabel("integrations")}
          </SettingsLink>
          .
        </>
      )}
    </Callout>
  );
}

export function ReaddedMergePrompt({
  account,
}: {
  account: { id: number; accountName: string };
}) {
  const { id: copyId, accountName } = account;
  const user = useUser();
  const utils = trpc.useUtils();
  const canMerge = isAdmin(user);
  const { data } = trpc.simplefin.listReaddedAccounts.useQuery(undefined, {
    enabled: canMerge,
  });
  const merge = trpc.simplefin.mergeReaddedAccount.useMutation({
    onSuccess: () => {
      utils.simplefin.invalidate();
      utils.mortgage.invalidate();
      utils.assets.invalidate();
    },
  });
  const candidates = data?.find((c) => c.copyId === copyId)?.candidates ?? [];
  if (!canMerge || candidates.length === 0) return null;

  const onMerge = async (keep: (typeof candidates)[number]) => {
    const ok = await confirmWithDiff(
      `Merge "${accountName}" into "${keep.accountName}"? This can't be undone.`,
      [
        `"${keep.accountName}" keeps its links and its history, and is counted like the new account.`,
        `"${accountName}"'s balances, holdings and transactions move to it, and it takes that account's SimpleFIN name and feed.`,
        `"${accountName}" goes from the list.`,
        `Only merge if "${keep.accountName}" is gone from SimpleFIN, not just missing from one sync.`,
      ],
      "Merge",
    );
    if (ok) merge.mutate({ copyId, keepId: keep.id });
  };

  return (
    <div className="text-caption text-muted mt-0.5 pl-6">
      {candidates.map((keep) => (
        <p key={keep.id}>
          Looks like a re-added account: merge into{" "}
          <span className="text-primary">{keep.accountName}</span>
          {keep.linked ? " (linked)" : ""}?{" "}
          <TextAction
            tone="link"
            disabled={merge.isPending}
            onClick={() => void onMerge(keep)}
          >
            Merge
          </TextAction>
        </p>
      ))}
      <FormError error={merge.error} />
    </div>
  );
}
