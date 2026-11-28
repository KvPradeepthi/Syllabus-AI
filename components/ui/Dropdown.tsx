"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

export type DropdownItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
};

export type DropdownProps = {
  triggerLabel: string;
  trigger?: ReactNode;
  items: readonly DropdownItem[];
  align?: "left" | "right";
  className?: string;
};

export function Dropdown({
  triggerLabel,
  trigger,
  items,
  align = "right",
  className,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleEscape(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  function focusEnabledItem(startIndex: number, step: 1 | -1) {
    if (items.length === 0) return;
    for (let offset = 0; offset < items.length; offset++) {
      const idx = (startIndex + offset * step + items.length) % items.length;
      if (!items[idx].disabled) {
        itemRefs.current[idx]?.focus();
        return;
      }
    }
  }

  function handleTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      if (!open) {
        e.preventDefault();
        setOpen(true);
        requestAnimationFrame(() => focusEnabledItem(0, 1));
      }
    }
  }

  function handleMenuKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusEnabledItem(index + 1, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusEnabledItem(index - 1, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusEnabledItem(0, 1);
    } else if (e.key === "End") {
      e.preventDefault();
      focusEnabledItem(items.length - 1, -1);
    }
  }

  return (
    <div ref={containerRef} className={cn("relative inline-flex", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={trigger ? triggerLabel : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-ink-line bg-ink-raised px-3 py-1.5 font-mono text-xs uppercase tracking-wide text-paper-dim hover:text-paper hover:border-paper-dim transition-colors cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter"
        )}
      >
        {trigger ?? (
          <>
            <span>{triggerLabel}</span>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 6L8 10L12 6"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </>
        )}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={triggerLabel}
          className={cn(
            "absolute top-full mt-2 z-40 min-w-48 rounded-[var(--radius-lg)] border border-ink-line bg-ink-raised p-1.5 shadow-[var(--shadow-lg)]",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          {items.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                setOpen(false);
                item.onSelect();
              }}
              onKeyDown={(e) => handleMenuKeyDown(e, idx)}
              className={cn(
                "w-full flex items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-left text-sm transition-colors cursor-pointer",
                "focus-visible:outline-none focus-visible:bg-ink-hover focus-visible:ring-2 focus-visible:ring-highlighter",
                "disabled:opacity-40 disabled:pointer-events-none",
                item.danger
                  ? "text-coral hover:bg-coral/15"
                  : "text-paper hover:bg-ink-hover"
              )}
            >
              {item.icon && <span className="shrink-0">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
