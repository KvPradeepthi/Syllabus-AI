"use client";

import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { cn } from "./cn";

export type FileUploadProps = {
  accept?: string;
  disabled?: boolean;
  label?: string;
  description?: string;
  dragActiveLabel?: string;
  error?: string | null;
  onFileSelect: (file: File) => void;
  className?: string;
};

export function FileUpload({
  accept,
  disabled = false,
  label = "Drag your file here",
  description = "or click to browse",
  dragActiveLabel = "Drop it.",
  error,
  onFileSelect,
  className,
}: FileUploadProps) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const descriptionId = useId();

  function openPicker() {
    if (!disabled) {
      inputRef.current?.click();
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelect(file);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!disabled && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      openPicker();
    }
  }

  return (
    <div className={cn("w-full", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={label}
        aria-describedby={descriptionId}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        className={cn(
          "relative rounded-[var(--radius-xl)] border-2 border-dashed p-6 sm:p-12 text-center transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter focus-visible:ring-offset-2 focus-visible:ring-offset-ink",
          disabled
            ? "cursor-not-allowed opacity-55 border-ink-line"
            : "cursor-pointer",
          error
            ? "border-coral/70 bg-coral/5"
            : dragOver && !disabled
              ? "border-highlighter bg-ink-raised"
              : "border-ink-line hover:border-paper-dim"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          tabIndex={-1}
          aria-hidden="true"
          accept={accept}
          disabled={disabled}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onFileSelect(file);
          }}
        />
        <p className="font-display text-lg text-paper mb-2">
          {dragOver && !disabled ? dragActiveLabel : label}
        </p>
        <p id={descriptionId} className="text-paper-dim text-sm">
          {description}
        </p>
      </div>
    </div>
  );
}
