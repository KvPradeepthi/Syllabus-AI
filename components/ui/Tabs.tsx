"use client";

import {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "./cn";

type TabsContextValue = {
  activeValue: string;
  onSelect: (value: string) => void;
  baseId: string;
  registerTrigger: (value: string, el: HTMLButtonElement | null) => void;
  focusRelative: (currentValue: string, delta: number | "first" | "last") => void;
};

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext() {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error("Tabs subcomponents must be used inside <Tabs>");
  }
  return ctx;
}

export type TabsProps = {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  children: ReactNode;
  className?: string;
};

export function Tabs({ value, defaultValue = "", onValueChange, children, className }: TabsProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const activeValue = value !== undefined ? value : uncontrolledValue;
  const baseId = useId();
  const triggersRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const orderRef = useRef<string[]>([]);

  const registerTrigger = useCallback((triggerValue: string, el: HTMLButtonElement | null) => {
    if (el) {
      triggersRef.current.set(triggerValue, el);
      if (!orderRef.current.includes(triggerValue)) {
        orderRef.current.push(triggerValue);
      }
    } else {
      triggersRef.current.delete(triggerValue);
      orderRef.current = orderRef.current.filter((v) => v !== triggerValue);
    }
  }, []);

  const onSelect = useCallback(
    (nextValue: string) => {
      if (value === undefined) {
        setUncontrolledValue(nextValue);
      }
      onValueChange?.(nextValue);
    },
    [onValueChange, value]
  );

  const focusRelative = useCallback(
    (currentValue: string, delta: number | "first" | "last") => {
      const enabledValues = orderRef.current.filter((v) => {
        const el = triggersRef.current.get(v);
        return el && !el.disabled;
      });
      if (enabledValues.length === 0) return;

      let targetValue: string;
      if (delta === "first") {
        targetValue = enabledValues[0];
      } else if (delta === "last") {
        targetValue = enabledValues[enabledValues.length - 1];
      } else {
        const idx = enabledValues.indexOf(currentValue);
        const nextIdx = (idx + delta + enabledValues.length) % enabledValues.length;
        targetValue = enabledValues[nextIdx];
      }

      const targetEl = triggersRef.current.get(targetValue);
      if (targetEl) {
        targetEl.focus();
        onSelect(targetValue);
      }
    },
    [onSelect]
  );

  return (
    <TabsContext.Provider
      value={{ activeValue, onSelect, baseId, registerTrigger, focusRelative }}
    >
      <div className={cn("w-full", className)}>{children}</div>
    </TabsContext.Provider>
  );
}

export type TabsListProps = {
  children: ReactNode;
  variant?: "underline" | "pills";
  className?: string;
  "aria-label"?: string;
};

export function TabsList({
  children,
  variant = "underline",
  className,
  "aria-label": ariaLabel,
}: TabsListProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        variant === "underline"
          ? "flex w-full border-b border-ink-line"
          : "inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-ink-raised border border-ink-line p-1",
        className
      )}
    >
      {children}
    </div>
  );
}

export type TabsTriggerProps = {
  value: string;
  children: ReactNode;
  variant?: "underline" | "pills";
  disabled?: boolean;
  className?: string;
};

export function TabsTrigger({
  value,
  children,
  variant = "underline",
  disabled = false,
  className,
}: TabsTriggerProps) {
  const { activeValue, onSelect, baseId, registerTrigger, focusRelative } = useTabsContext();
  const isSelected = activeValue === value;
  const tabId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusRelative(value, 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusRelative(value, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusRelative(value, "first");
    } else if (e.key === "End") {
      e.preventDefault();
      focusRelative(value, "last");
    }
  }

  return (
    <button
      ref={(el) => registerTrigger(value, el)}
      id={tabId}
      type="button"
      role="tab"
      aria-selected={isSelected}
      aria-controls={panelId}
      tabIndex={isSelected ? 0 : -1}
      disabled={disabled}
      onClick={() => onSelect(value)}
      onKeyDown={handleKeyDown}
      className={cn(
        "font-mono text-xs uppercase tracking-wide transition-colors duration-150 cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter",
        "disabled:opacity-45 disabled:pointer-events-none",
        variant === "underline"
          ? cn(
              "flex-1 py-3 text-center border-b-2 -mb-px",
              isSelected
                ? "border-highlighter text-highlighter"
                : "border-transparent text-paper-dim hover:text-paper"
            )
          : cn(
              "px-3.5 py-1.5 rounded-[var(--radius-pill)]",
              isSelected
                ? "bg-highlighter text-ink font-medium"
                : "text-paper-dim hover:text-paper"
            ),
        className
      )}
    >
      {children}
    </button>
  );
}

export type TabsContentProps = {
  value: string;
  children: ReactNode;
  keepMounted?: boolean;
  className?: string;
};

export function TabsContent({
  value,
  children,
  keepMounted = false,
  className,
}: TabsContentProps) {
  const { activeValue, baseId } = useTabsContext();
  const isSelected = activeValue === value;
  const tabId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  if (!isSelected && !keepMounted) return null;

  return (
    <div
      id={panelId}
      role="tabpanel"
      aria-labelledby={tabId}
      hidden={!isSelected}
      tabIndex={0}
      className={cn("focus-visible:outline-none", !isSelected && "hidden", className)}
    >
      {children}
    </div>
  );
}
