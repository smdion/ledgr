"use client";

/** The House page's Your Home card: the home's purchase price and value, and its form. */
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { confirm } from "@/components/ui/confirm-dialog";
import { TextAction } from "@/components/ui/text-action";
import {
  HomeFields,
  homeForm,
  homeOf,
  type HomeForm,
} from "@/components/net-worth/home-fields";
import { isAdmin, useUser } from "@/lib/context/user-context";
import type { Home } from "@/lib/pure/net-worth/home-value";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";

/** The card's form and saves. The page calls it, so they outlast a reload of its data. */
export function useHomeEdits(invalidateAll: () => void) {
  // Null: the form is closed.
  const [form, setForm] = useState<HomeForm | null>(null);
  // The saves are admin-only.
  const canEdit = isAdmin(useUser());
  const onSuccess = () => {
    invalidateAll();
    setForm(null);
  };
  const save = trpc.assets.saveHome.useMutation({ onSuccess });
  const remove = trpc.assets.removeHome.useMutation({ onSuccess });
  return { form, setForm, canEdit, save, remove };
}

export function HomeCard({
  home,
  edits,
}: {
  home: Home | null;
  edits: ReturnType<typeof useHomeEdits>;
}) {
  const { form, setForm, canEdit, save, remove } = edits;
  return (
    <Card
      title="Your Home"
      titleAs="h2"
      headerRight={
        canEdit &&
        !form && (
          <span className="inline-flex items-center gap-3">
            <TextAction tone="link" onClick={() => setForm(homeForm(home))}>
              {home ? "Edit" : "Add your home"}
            </TextAction>
            {home && (
              <TextAction
                tone="danger"
                onClick={async () => {
                  if (await confirm("Remove your home?", "Remove home"))
                    remove.mutate();
                }}
              >
                Remove
              </TextAction>
            )}
          </span>
        )
      }
    >
      {home ? (
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted">Purchase price</dt>
            <dd className="font-medium">
              {formatCurrency(Number(home.purchasePrice))}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Value today</dt>
            <dd className="font-medium">
              {home.estimatedValue === null
                ? "Same as purchase price"
                : formatCurrency(Number(home.estimatedValue))}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="text-faint text-sm">
          No home entered. A home counts in your net worth with or without a
          mortgage. If you listed yours under Other Assets on the{" "}
          <Link href="/assets" className="text-blue-600 hover:underline">
            Assets
          </Link>{" "}
          page, delete it there so it doesn&apos;t count twice.
        </p>
      )}
      {form && (
        <div className="mt-4 border-t pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <HomeFields form={form} setForm={setForm} />
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={() => save.mutate(homeOf(form))}
              disabled={!form.purchasePrice || save.isPending}
            >
              Save
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
