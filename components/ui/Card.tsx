import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type CardVariant = "default" | "elevated" | "interactive" | "accent" | "success" | "danger";
export type CardPadding = "none" | "sm" | "md" | "lg";

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  variant?: CardVariant;
  padding?: CardPadding;
};

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bg-ink-raised border border-ink-line",
  elevated: "bg-ink-raised border border-ink-line shadow-[var(--shadow-md)]",
  interactive:
    "bg-ink-raised border border-ink-line transition-colors duration-150 hover:border-paper-dim/70 hover:bg-ink-hover",
  accent: "bg-highlighter/10 border border-highlighter/40",
  success: "bg-teal/10 border border-teal/40",
  danger: "bg-coral/10 border border-coral/40",
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3.5",
  md: "p-5",
  lg: "p-6 sm:p-8",
};

export function Card({
  variant = "default",
  padding = "md",
  className,
  ...props
}: CardProps) {
  return (
    <div
      className={cn("rounded-[var(--radius-lg)]", VARIANT_CLASSES[variant], PADDING_CLASSES[padding], className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 mb-4", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("font-display text-lg font-semibold text-paper", className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-paper-dim leading-relaxed", className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("text-sm text-paper", className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mt-4 pt-4 border-t border-ink-line/70 flex items-center justify-between gap-3", className)}
      {...props}
    />
  );
}
