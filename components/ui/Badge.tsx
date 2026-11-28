import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type BadgeVariant = "default" | "accent" | "success" | "danger" | "outline";
export type BadgeSize = "sm" | "md";

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  wrap?: boolean;
};

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-ink-hover text-paper-dim border border-ink-line",
  accent: "bg-highlighter/15 text-highlighter border border-highlighter/40",
  success: "bg-teal/15 text-teal border border-teal/40",
  danger: "bg-coral/15 text-coral border border-coral/40",
  outline: "bg-transparent text-paper-dim border border-ink-line",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-paper-dim",
  accent: "bg-highlighter",
  success: "bg-teal",
  danger: "bg-coral",
  outline: "bg-paper-dim",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-[11px]",
  md: "px-2.5 py-1 text-xs",
};

export function Badge({
  variant = "default",
  size = "sm",
  dot = false,
  wrap = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] font-mono tracking-wide max-w-full",
        wrap ? "whitespace-normal text-left leading-snug" : "whitespace-nowrap",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOT_CLASSES[variant])} aria-hidden="true" />}
      {children}
    </span>
  );
}
