"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";
import type { ButtonSize, ButtonVariant } from "./Button";

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  "aria-label": string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-highlighter text-ink hover:brightness-105",
  secondary: "bg-ink-raised text-paper border border-ink-line hover:bg-ink-hover hover:border-paper-dim/60",
  outline: "bg-transparent text-paper-dim border border-ink-line hover:text-paper hover:border-paper-dim",
  ghost: "bg-transparent text-paper-dim hover:text-paper hover:bg-ink-raised",
  danger: "bg-coral/15 text-coral border border-coral/40 hover:bg-coral/25 hover:border-coral",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 w-8 rounded-[var(--radius-sm)]",
  md: "h-9 w-9 rounded-[var(--radius-md)]",
  lg: "h-11 w-11 rounded-[var(--radius-md)]",
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, variant = "ghost", size = "md", className, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter focus-visible:ring-offset-2 focus-visible:ring-offset-ink",
          "disabled:opacity-45 disabled:pointer-events-none",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        {icon}
      </button>
    );
  }
);

IconButton.displayName = "IconButton";
