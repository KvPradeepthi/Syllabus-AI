"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  error?: string;
  leftAdornment?: ReactNode;
  rightAdornment?: ReactNode;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, leftAdornment, rightAdornment, id, className, type = "text", ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="font-mono text-xs uppercase tracking-wide text-paper-dim">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftAdornment && (
            <span className="absolute left-3 text-paper-dim pointer-events-none flex items-center">
              {leftAdornment}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            type={type}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              "w-full h-10 rounded-[var(--radius-md)] bg-ink-raised border text-sm text-paper placeholder:text-paper-dim/75 transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter focus-visible:border-highlighter",
              "disabled:opacity-50 disabled:cursor-not-allowed",
              error ? "border-coral focus-visible:ring-coral focus-visible:border-coral" : "border-ink-line hover:border-paper-dim/60",
              leftAdornment ? "pl-9" : "px-3.5",
              rightAdornment ? "pr-9" : "pr-3.5",
              className
            )}
            {...props}
          />
          {rightAdornment && (
            <span className="absolute right-3 text-paper-dim flex items-center">{rightAdornment}</span>
          )}
        </div>
        {error && (
          <p id={errorId} role="alert" className="text-xs text-coral">
            {error}
          </p>
        )}
        {!error && hint && (
          <p id={hintId} className="text-xs text-paper-dim">
            {hint}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
