/** Compare Years: the server shell for CompareContent, which loads its own data. */
import { CompareContent } from "./compare-content";

/** Also the name a browser gives the page saved as a PDF. */
export const metadata = { title: "Compare Years - Ledgr" };

export default function CompareYearsPage() {
  return <CompareContent />;
}
