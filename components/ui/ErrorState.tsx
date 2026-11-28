import { cn } from "./cn";
import { Button } from "./Button";

export type ErrorStateProps = {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-[var(--radius-lg)] border border-coral/40 bg-coral/10 p-4 sm:p-5 text-coral flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3",
        className
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-coral/50 font-mono text-xs"
        >
          !
        </span>
        <div className="flex flex-col gap-0.5">
          <p className="font-display text-sm font-semibold text-coral">{title}</p>
          <p className="text-sm text-coral/90 leading-relaxed">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="danger"
          size="sm"
          onClick={onRetry}
          className="shrink-0 font-mono uppercase tracking-wide"
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
