import Link from "next/link";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import { GROWTH_CARD_HREF, glidePathMixHref } from "@/lib/config/growth-links";
import { CHOOSE_GROWTH } from "@/lib/config/display-labels/growth-choice";

/** "Edit the glide path", to where this glide path's mix is edited; with no growth choice made yet,
 *  to where it is made. */
export function GlidePathEditLink({
  glidePath,
}: {
  glidePath: GlidePathKey | null;
}) {
  if (glidePath === null)
    return (
      <Link href={GROWTH_CARD_HREF} className="text-blue-600 hover:underline">
        {CHOOSE_GROWTH}
      </Link>
    );
  return (
    <Link
      href={glidePathMixHref(glidePath)}
      className="text-blue-600 hover:underline"
    >
      Edit the glide path
    </Link>
  );
}
