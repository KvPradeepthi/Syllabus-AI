"use client";

import { forwardRef, useId, type TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: string;
  error?: string;
  showCount?: boolean;
};

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, error, showCount = false, id, maxLength, value, className, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const hintId = hint ? `${textareaId}-hint` : undefined;
    const errorId = error ? `${textareaId}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
    const currentLength = typeof value === "string" ? value.length : 0;

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && (
          <label htmlFor={textareaId} className="font-mono text-xs uppercase tracking-wide text-paper-dim">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          value={value}
          maxLength={maxLength}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "w-full rounded-[var(--radius-md)] bg-ink-raised border p-3.5 text-sm text-paper placeholder:text-paper-dim/75 transition-colors duration-150 resize-y",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter focus-visible:border-highlighter",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            error ? "border-coral focus-visible:ring-coral focus-visible:border-coral" : "border-ink-line hover:border-paper-dim/60",
            className
          )}
          {...props}
        />
        <div className="flex items-center justify-between gap-3">
          <div className="min-h-4">
            {error ? (
              <p id={errorId} role="alert" className="text-xs text-coral">
                {error}
              </p>
            ) : hint ? (
              <p id={hintId} className="text-xs text-paper-dim">
                {hint}
              </p>
            ) : null}
          </div>
          {showCount && (
            <span className="font-mono text-[11px] text-paper-dim shrink-0">
              {currentLength}
              {maxLength ? `/${maxLength}` : ""}
            </span>
          )}
        </div>
      </div>
    );
  }
);

Textarea.displayName = "Textarea";
