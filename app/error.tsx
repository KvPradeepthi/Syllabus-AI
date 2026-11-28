"use client";

import { useEffect } from "react";
import { Button, Card } from "@/components/ui";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled UI error:", error?.digest || "client-boundary");
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center px-6 py-12 bg-ink text-paper">
      <Card padding="lg" className="max-w-md w-full space-y-4 text-center">
        <p className="font-mono text-xs tracking-widest uppercase text-coral">
          Unexpected Error
        </p>
        <h1 className="font-display text-2xl font-semibold text-paper">
          Something went wrong in the workspace
        </h1>
        <p className="text-sm text-paper-dim leading-relaxed">
          Your saved study plans remain safely stored in this browser&apos;s local storage. Try
          reloading this view to recover cleanly.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Button variant="primary" size="md" onClick={reset}>
            Try again
          </Button>
          <Button
            variant="outline"
            size="md"
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload app
          </Button>
        </div>
      </Card>
    </div>
  );
}
