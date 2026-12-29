"use client";

/** The children on this year's return, as birth years, on the Taxes page: what the child tax
 *  credit counts. Admins type them here (SK_CHILD_BIRTH_YEARS). */
import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";
import { SK_CHILD_BIRTH_YEARS } from "@/lib/constants/settings-keys";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { toast } from "@/lib/hooks/use-toast";
import {
  childBirthYearsText,
  parseChildBirthYears,
} from "@/lib/pure/tax/child-birth-years";
import { trpc } from "@/lib/trpc";

const HELP =
  "The birth year of each child you claim, such as 2015, 2018. Type None if you have no children. The child tax credit counts a child who is under 17 at the end of the year, so it stops by itself in the year they turn 17.";

export function ChildrenRow({ birthYears }: { birthYears: number[] | null }) {
  const user = useUser();
  const utils = trpc.useUtils();
  const upsert = trpc.settings.appSettings.upsert.useMutation({
    onSuccess: () =>
      Promise.all([
        utils.settings.appSettings.invalidate(),
        utils.paycheck.invalidate(),
        utils.projection.invalidate(),
      ]),
  });
  const save = (text: string) => {
    const value = parseChildBirthYears(text);
    if (value === undefined)
      toast.error("Type each birth year, such as 2015, 2018, or None.");
    else upsert.mutate({ key: SK_CHILD_BIRTH_YEARS, value });
  };
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted inline-flex items-center">
        Children&apos;s birth years
        <HelpTip text={HELP} />
      </span>
      <InlineEdit
        value={childBirthYearsText(birthYears)}
        onSave={save}
        formatDisplay={(text) => text || "Not entered"}
        className="text-primary"
        isEditable={isAdmin(user) && !upsert.isPending}
        ariaLabel="Children's birth years"
      />
    </div>
  );
}
