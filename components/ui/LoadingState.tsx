import { cn } from "./cn";
import { Spinner } from "./Spinner";

export type LoadingStateProps = {
  message?: string;
  description?: string;
  className?: string;
};

export function LoadingState({
  message = "Loading...",
  description,
  className,
}: LoadingStateProps) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "rounded-[var(--radius-lg)] border border-ink-line bg-ink-raised/70 p-6 flex flex-col items-center justify-center text-center gap-2.5",
        className
      )}
    >
      <Spinner size="md" label="Loading" className="text-highlighter" />
      <p className="font-mono text-sm text-paper">{message}</p>
      {description && <p className="text-xs text-paper-dim max-w-sm leading-relaxed">{description}</p>}
    </div>
  );
}
