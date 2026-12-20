import { MethodologyTableHead } from "./methodology-table";
import {
  CLASS_CORRELATIONS,
  CORRELATION_DATA,
  CORRELATION_YEARS,
} from "@/lib/config/class-correlations";

/** How the asset classes move together: the values, how Ledgr worked them out, and from whose
 *  data. */
export function ClassCorrelationsText() {
  return (
    <>
      <h4 className="text-secondary mt-4 font-semibold">
        How the classes move together
      </h4>
      <p>
        1 means two classes always rise and fall together, 0 means one says
        nothing about the other, and below 0 means they tend to move opposite
        ways. Ledgr worked these out from public market history,{" "}
        {CORRELATION_YEARS}. Nobody knows what the next 30 years will bring: US
        stocks and US bonds moved together before 2000, apart from 2000 to 2021,
        and together again since.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <MethodologyTableHead headers={["Classes", "Correlation"]} />
          <tbody className="divide-y">
            {CLASS_CORRELATIONS.map(([a, b, value]) => (
              <tr key={`${a}/${b}`}>
                <td className="py-1.5 pr-3">
                  {a} and {b}
                </td>
                <td className="tabular-nums">{value.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Each is the correlation of 12-month returns. Bonds are 6-year government
        bonds, priced from published yields. International bonds are two-thirds
        German and one-third Japanese, with the currency hedged. International
        stocks begin in 1990 and TIPS in 1999, and Stambaugh&apos;s method
        (1997) joins those shorter histories to the longer ones.
      </p>
      <p>
        Created by Ledgr, by editing and combining data from these publishers.
        None of them made or checked the result:
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {CORRELATION_DATA.map(({ publisher, data, url, licence }) => (
          <li key={publisher}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              {publisher}
            </a>
            : {data}.
            {licence && (
              <>
                {" "}
                <a
                  href={licence.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {licence.name}
                </a>
                .
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
