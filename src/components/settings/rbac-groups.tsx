"use client";

/** Settings → Access Control → Roles: which Authentik group's members are admins, and who else has saved changes. */
import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import { WAITS_FOR_REFRESH } from "@/lib/refresh-after-save";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { FormInput } from "@/components/forms/form-input";
import { SettingsQueryBoundary, queryPending } from "./settings-query-boundary";
import { DEFAULT_ADMIN_GROUP } from "@/lib/config/roles";

export function RbacGroupsSettings() {
  const query = trpc.settings.rbacGroups.get.useQuery();
  const { data } = query;
  // What is typed over the saved name; null while nothing is.
  const [typed, setTyped] = useState<string | null>(null);
  const save = trpc.settings.rbacGroups.save.useMutation({
    // The typed name goes once the saved one is read, so the old one never flashes.
    ...WAITS_FOR_REFRESH,
    onSuccess: () => setTyped(null),
  });

  if (queryPending(query) || !data)
    return <SettingsQueryBoundary query={query} />;

  const adminGroup = typed ?? data.adminGroup;

  return (
    <div className="space-y-6">
      <Card title="Roles" titleAs="h2">
        <ul className="text-muted mb-4 list-inside list-disc space-y-1 text-sm">
          <li>
            An <strong>admin</strong> sees and changes everything.
          </li>
          <li>
            A <strong>viewer</strong> sees every page but can&apos;t change
            anything, and can&apos;t open the pages that hold keys and
            connections.
          </li>
          <li>
            A local admin is always an admin. Someone who signs in with
            Authentik is an admin if they are in the group below, and a viewer
            if they aren&apos;t.
          </li>
        </ul>

        <div className="flex items-center gap-3">
          <label
            htmlFor="rbac-group-admin"
            className="text-secondary w-32 shrink-0 text-sm font-medium"
          >
            Admin group
          </label>
          <FormInput
            id="rbac-group-admin"
            type="text"
            value={adminGroup}
            onChange={(e) => setTyped(e.target.value)}
            className="flex-1"
            placeholder={DEFAULT_ADMIN_GROUP}
          />
          <Button
            size="sm"
            onClick={() => save.mutate({ adminGroup })}
            disabled={adminGroup === data.adminGroup || save.isPending}
          >
            {save.isPending ? "Saving..." : "Save"}
          </Button>
        </div>
        <p className="text-muted mt-2 text-xs">
          The name of a group in Authentik. If you sign in with Authentik, you
          can change it only to a group you are in. A change takes effect the
          next time each person signs in.
        </p>
      </Card>

      {data.pastEditors.length > 0 && (
        <Callout tone="info" title="Who has saved changes">
          <p className="mt-1">
            These people have saved changes in Ledgr. Any of them who isn&apos;t
            in the Admin group can now only look. To let someone edit, add them
            to that group in Authentik.
          </p>
          <ul className="mt-2 list-inside list-disc">
            {data.pastEditors.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </Callout>
      )}
    </div>
  );
}
