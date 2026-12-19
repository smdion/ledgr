import Link from "next/link";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import { glidePathMixHref } from "@/lib/config/growth-links";

/** "Edit the glide path", to where this glide path's mix is edited. */
export function GlidePathEditLink({ glidePath }: { glidePath: GlidePathKey }) {
  return (
    <Link
      href={glidePathMixHref(glidePath)}
      className="text-blue-600 hover:underline"
    >
      Edit the glide path
    </Link>
  );
}
