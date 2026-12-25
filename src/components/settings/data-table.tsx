"use client";

/** Generic CRUD data table component with column rendering, inline add/edit forms, and row deletion — used by settings tabs like People. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { confirm } from "@/components/ui/confirm-dialog";
import {
  TABLE_CELL,
  TABLE_HEAD_CELL,
  TABLE_ROW,
  TableFrame,
} from "@/components/ui/table-frame";
import { TextAction } from "@/components/ui/text-action";

type Column<T> = {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode;
};

type Props<T extends { id: number }> = {
  title: string;
  columns: Column<T>[];
  data: T[] | undefined;
  isLoading: boolean;
  onDelete?: (id: number) => void;
  isDeleting?: boolean;
  renderForm?: (editing: T | null, onClose: () => void) => React.ReactNode;
};

export function DataTable<T extends { id: number }>({
  title,
  columns,
  data,
  isLoading,
  onDelete,
  isDeleting,
  renderForm,
}: Props<T>) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);

  if (isLoading) {
    return <div className="text-muted">Loading {title.toLowerCase()}...</div>;
  }

  return (
    <Card
      title={title}
      titleAs="h2"
      headerRight={
        renderForm && (
          <Button
            size="md"
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
            className="!font-normal"
          >
            Add
          </Button>
        )
      }
    >
      {showForm && renderForm && (
        <div className="bg-surface-sunken mb-4 rounded border p-4">
          {renderForm(editing, () => {
            setShowForm(false);
            setEditing(null);
          })}
        </div>
      )}

      {!data || data.length === 0 ? (
        <p className="text-muted text-sm">
          No {title.toLowerCase()} configured.
        </p>
      ) : (
        <TableFrame>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} className={`${TABLE_HEAD_CELL} text-left`}>
                  {col.label}
                </th>
              ))}
              {(onDelete || renderForm) && (
                <th className={`${TABLE_HEAD_CELL} w-24 text-right`}>
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.id} className={TABLE_ROW}>
                {columns.map((col) => (
                  <td key={col.key} className={TABLE_CELL}>
                    {col.render
                      ? col.render(row)
                      : String((row as Record<string, unknown>)[col.key] ?? "")}
                  </td>
                ))}
                {(onDelete || renderForm) && (
                  <td className={`${TABLE_CELL} space-x-3 text-right`}>
                    {renderForm && (
                      <TextAction
                        tone="link"
                        onClick={() => {
                          setEditing(row);
                          setShowForm(true);
                        }}
                      >
                        Edit
                      </TextAction>
                    )}
                    {onDelete && (
                      <TextAction
                        tone="danger"
                        onClick={async () => {
                          if (await confirm("Delete this record?", "Delete"))
                            onDelete(row.id);
                        }}
                        disabled={isDeleting}
                      >
                        Delete
                      </TextAction>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}
    </Card>
  );
}

/** A DataTable form's submit (Create, or Update while editing) and Cancel. */
export function DataTableFormActions({
  className,
  editing,
  isPending,
  onCancel,
}: {
  className: string;
  editing: boolean;
  isPending: boolean;
  onCancel: () => void;
}) {
  return (
    <div className={className}>
      <Button
        size="md"
        type="submit"
        disabled={isPending}
        className="!font-normal"
      >
        {editing ? "Update" : "Create"}
      </Button>
      <Button type="button" variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
