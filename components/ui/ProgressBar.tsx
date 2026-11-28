import { cn } from "./cn";

export type ProgressVariant = "accent" | "success" | "danger";
export type ProgressSize = "sm" | "md";

export type ProgressBarProps = {
  value: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  variant?: ProgressVariant;
  size?: ProgressSize;
  className?: string;
};

const BAR_COLORS: Record<ProgressVariant, string> = {
  accent: "bg-highlighter",
  success: "bg-teal",
  danger: "bg-coral",
};

const TRACK_HEIGHTS: Record<ProgressSize, string> = {
  sm: "h-1.5",
  md: "h-2.5",
};

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = false,
  variant = "accent",
  size = "sm",
  className,
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.max(0, Math.min(value, safeMax));
  const percent = Math.round((clamped / safeMax) * 100);

  return (
    <div className={cn("w-full flex flex-col gap-1.5", className)}>
      {(label || showValue) && (
        <div className="flex items-center justify-between gap-2 font-mono text-xs">
          {label && <span className="text-paper-dim uppercase tracking-wider">{label}</span>}
          {showValue && <span className="text-highlighter font-medium">{percent}%</span>}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label ?? "Progress"}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className={cn("w-full bg-ink-line rounded-[var(--radius-pill)] overflow-hidden", TRACK_HEIGHTS[size])}
      >
        <div
          className={cn("h-full transition-[width] duration-300 ease-out rounded-[var(--radius-pill)]", BAR_COLORS[variant])}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
