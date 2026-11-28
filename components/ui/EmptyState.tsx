import type { ReactNode } from "react";
import { cn } from "./cn";

export type EmptyStateProps = {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-lg)] border border-ink-line bg-ink-raised/60 p-8 text-center flex flex-col items-center justify-center gap-2",
        className
      )}
    >
      {icon && (
        <div className="mb-1 text-paper-dim flex items-center justify-center" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="font-display text-base font-semibold text-paper">{title}</h3>
      {description && <p className="text-sm text-paper-dim max-w-md leading-relaxed">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
