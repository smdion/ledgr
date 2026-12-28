"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import {
  buttonClasses,
  iconButtonClasses,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonSize,
} from "./button-looks";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon rendered before the label. */
  icon?: ReactNode;
};

/**
 * Shared button. Looks: primary, secondary, ghost, danger (a dialog's
 * confirm) and danger-ghost (a row's Delete). Sizes: xs, sm, md.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      icon,
      className = "",
      children,
      disabled,
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        disabled={disabled}
        className={`${buttonClasses(variant, size)} ${className}`}
        {...props}
      >
        {icon}
        {children}
      </button>
    );
  },
);

type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "children"
> & {
  /** The button's name: an icon alone has none a screen reader can read. */
  "aria-label": string;
  variant?: "ghost" | "danger-ghost";
  size?: IconButtonSize;
  children: ReactNode;
};

/**
 * A square button holding one icon, such as a dialog's close "×". Its hover
 * tooltip is its label unless `title` says more.
 */
export function IconButton({
  variant = "ghost",
  size = "sm",
  className = "",
  type = "button",
  title,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`${iconButtonClasses(variant, size)} ${className}`}
      title={title ?? props["aria-label"]}
      {...props}
    />
  );
}
