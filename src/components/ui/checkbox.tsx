import { forwardRef, type InputHTMLAttributes } from "react";

type CheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "className"
> & {
  className?: string;
};

/** The one checkbox: a pick in a list. An on/off setting is `Toggle`. */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox({ className = "", ...props }, ref) {
    return (
      <input
        ref={ref}
        type="checkbox"
        className={`h-4 w-4 shrink-0 accent-blue-600 disabled:opacity-50 ${className}`}
        {...props}
      />
    );
  },
);
