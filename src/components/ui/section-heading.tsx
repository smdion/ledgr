import type { ReactNode } from "react";

/** A heading inside a Card: an uppercase caption in text-muted. */
export function SectionHeading({
  as: Tag = "h4",
  className = "",
  children,
}: {
  as?: "h3" | "h4" | "h5";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      className={`text-caption text-muted font-medium tracking-wide uppercase ${className}`}
    >
      {children}
    </Tag>
  );
}
