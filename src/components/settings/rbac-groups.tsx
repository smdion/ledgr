"use client";

/** Settings tab for configuring RBAC by mapping Authentik OIDC group names to app permissions (admin, scenario, portfolio, etc.), with setup instructions and reset-to-defaults. */
import React, { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { FormInput } from "@/components/forms/form-input";
import { SettingsQueryBoundary, queryPending } from "./settings-query-boundary";
import { Badge } from "@/components/ui/badge";
import {
  PERMISSION_LABELS,
  PERMISSION_SCOPES,
} from "@/lib/config/display-labels";
import {
  DEFAULT_ADMIN_GROUP,
  DEFAULT_PERMISSION_GROUPS,
  PERMISSIONS,
  type Permission,
} from "@/lib/config/permissions";

/** One group-name row: its label, the name's input and any badge after it. */
function GroupField({
  id,
  label,
  value,
  placeholder,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <label
        htmlFor={id}
        className="text-secondary w-32 shrink-0 text-sm font-medium"
      >
        {label}
      </label>
      <FormInput
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1"
        placeholder={placeholder}
      />
      {children}
    </div>
  );
}

export function RbacGroupsSettings() {
  const utils = trpc.useUtils();
  const query = trpc.settings.rbacGroups.get.useQuery();
  const { data } = query;
  const save = trpc.settings.rbacGroups.save.useMutation({
    onSuccess: () => {
      setDirty(false);
      utils.settings.rbacGroups.get.invalidate();
      utils.settings.appSettings.list.invalidate();
    },
  });

  const [adminGroup, setAdminGroup] = useState("");
  const [permGroups, setPermGroups] = useState<
    Partial<Record<Permission, string>>
  >({});
  const [dirty, setDirty] = useState(false);

  // Sync local state when query data changes
  useEffect(() => {
    if (!data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync external data to local state
    setAdminGroup(data.adminGroup);
    const groups: Partial<Record<Permission, string>> = {};
    for (const p of data.permissions) {
      groups[p.permission] = p.group;
    }
    setPermGroups(groups);
    setDirty(false);
  }, [data]);

  if (queryPending(query) || !data)
    return <SettingsQueryBoundary query={query} />;

  const handleReset = () => {
    setAdminGroup(DEFAULT_ADMIN_GROUP);
    setPermGroups(DEFAULT_PERMISSION_GROUPS);
    setDirty(true);
  };

  return (
    <div className="space-y-6">
      <p className="text-muted -mt-2 text-xs">
        Assumes the Authentik OIDC connection is already set up (see the{" "}
        <strong>Authentik</strong> section) — this covers mapping its groups to
        app permissions.
      </p>

      {/* RBAC setup guide */}
      <Callout tone="info" title="RBAC Group Setup">
        <ol className="mt-2 list-inside list-decimal space-y-1.5">
          <li>
            In Authentik, go to <strong>Directory &rarr; Groups</strong> and
            create groups matching the names below.
          </li>
          <li>
            Assign users to the <strong>Admin</strong> group for full access, or
            to individual permission groups for selective access.
          </li>
          <li>
            Permissions are additive &mdash; a user in both{" "}
            <strong>Plan</strong> and <strong>Portfolio</strong> groups can
            manage both. A group that several permissions name grants them all.
          </li>
          <li>
            People in no group can view most pages and try a demo profile, but
            can&apos;t change your data.
          </li>
          <li>
            Group name changes below take effect on next user login (existing
            sessions keep their current permissions).
          </li>
        </ol>
        <div className="mt-3">
          <strong>Permission scope:</strong>
        </div>
        <ul className="mt-1 ml-2 list-inside list-disc space-y-0.5">
          {PERMISSIONS.map((permission) => (
            <li key={permission}>
              <strong>{PERMISSION_LABELS[permission]}</strong> &mdash;{" "}
              {PERMISSION_SCOPES[permission]}
            </li>
          ))}
        </ul>
      </Callout>

      <Card title="Authentik Group Mapping" titleAs="h2">
        <p className="text-muted mb-4 text-xs">
          Map Authentik group names to app permissions. Change these if your
          Authentik groups use different naming conventions. If you sign in
          through Authentik, you can change the Admin group only to one you are
          in.
        </p>

        <div className="space-y-3">
          <GroupField
            id="rbac-group-admin"
            label="Admin"
            value={adminGroup}
            placeholder={DEFAULT_ADMIN_GROUP}
            onChange={(value) => {
              setAdminGroup(value);
              setDirty(true);
            }}
          />

          {data.permissions.map((p) => (
            <GroupField
              key={p.permission}
              id={`rbac-group-${p.permission}`}
              label={PERMISSION_LABELS[p.permission]}
              value={permGroups[p.permission] ?? ""}
              placeholder={DEFAULT_PERMISSION_GROUPS[p.permission]}
              onChange={(value) => {
                setPermGroups((prev) => ({ ...prev, [p.permission]: value }));
                setDirty(true);
              }}
            >
              {p.isCustom && (
                <Badge color="amber" size="sm" case="normal">
                  custom
                </Badge>
              )}
            </GroupField>
          ))}
        </div>

        <div className="border-subtle mt-4 flex gap-2 border-t pt-3">
          <Button
            size="sm"
            onClick={() => save.mutate({ adminGroup, groups: permGroups })}
            disabled={!dirty || save.isPending}
          >
            {save.isPending ? "Saving..." : "Save"}
          </Button>
          <Button variant="secondary" size="sm" onClick={handleReset}>
            Reset to Defaults
          </Button>
        </div>
      </Card>
    </div>
  );
}
