import {
  CORRELATION_DATA,
  CORRELATION_YEARS,
} from "@/lib/config/class-correlations";

/** How the asset classes move together: how Ledgr worked the values out, and from whose data. */
export function ClassCorrelationsText() {
  return (
    <>
      <h4 className="text-secondary mt-4 font-semibold">
        How the classes move together
      </h4>
      <p>
        Ledgr worked these out from market history, {CORRELATION_YEARS}.
        Sources:
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {CORRELATION_DATA.map(({ publisher, url, licence }) => (
          <li key={publisher}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              {publisher}
            </a>
            {licence && (
              <>
                {" ("}
                <a
                  href={licence.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {licence.name}
                </a>
                )
              </>
            )}
          </li>
        ))}
      </ul>
      <p>
        Ledgr&apos;s own calculation from these publishers&apos; data; none of
        them made or checked it.
      </p>
    </>
  );
}
