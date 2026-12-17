/** What a card that reads today's portfolio snapshot shows while there is none. */
export function NoSnapshotNote({
  className = "text-faint text-sm",
}: {
  className?: string;
}) {
  return <p className={className}>No portfolio snapshot yet.</p>;
}
