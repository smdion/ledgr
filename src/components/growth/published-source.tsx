import type { MixSource } from "@/lib/config/published-mix";

/** Where published numbers come from: who published them, in what, when, and what Ledgr filled in.
 *  Nothing for numbers with no source (null), the household's own. */
export function PublishedSource({ source }: { source: MixSource | null }) {
  if (source === null) return null;
  const { publisher, product, document, date, url, note } = source;
  return (
    <p className="text-caption text-muted">
      Source: {publisher}, {product}.{" "}
      {url === null ? (
        document
      ) : (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {document}
        </a>
      )}
      , {date}.{note !== null && ` ${note}`}
    </p>
  );
}
