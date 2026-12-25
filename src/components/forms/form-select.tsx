import { forwardRef, type SelectHTMLAttributes } from "react";

type FormSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "className"
> & {
  className?: string;
  /** A small select inside a line's hint, sized to its text. */
  inline?: boolean;
};

const FULL = "w-full px-2 py-1 text-sm";
const INLINE = "w-auto max-w-full px-1 py-0 text-xs";

/**
 * Styled select matching the existing form patterns.
 */
export const FormSelect = forwardRef<HTMLSelectElement, FormSelectProps>(
  function FormSelect(
    { className = "", inline = false, children, ...props },
    ref,
  ) {
    return (
      <select
        ref={ref}
        className={`border-default bg-input-bg text-input-text rounded border ${inline ? INLINE : FULL} focus:ring-2 focus:ring-blue-500/50 focus:outline-none disabled:opacity-50 ${className}`}
        {...props}
      >
        {children}
      </select>
    );
  },
);
