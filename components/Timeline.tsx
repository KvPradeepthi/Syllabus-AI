import { TimelineItem } from "@/lib/types";

export default function Timeline({ items }: { items: TimelineItem[] }) {
  if (!items || items.length === 0) {
    return (
      <div className="rounded-xl border border-ink-line p-8 text-center text-paper-dim">
        <p className="font-mono text-sm">No timeline items available.</p>
      </div>
    );
  }

  const totalMinutes = items.reduce((sum, i) => sum + (i.estimatedMinutes || 0), 0);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  return (
    <div>
      <div className="flex items-baseline justify-between mb-6">
        <h2 className="font-display text-2xl font-semibold text-paper">Study timeline</h2>
        <span className="font-mono text-xs text-paper-dim">
          ~{hours > 0 ? `${hours}h ` : ""}
          {mins}m total
        </span>
      </div>
      <div className="relative pl-8">
        <div className="absolute left-[11px] top-2 bottom-2 w-px bg-ink-line" />
        <ul className="space-y-6">
          {items
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((item) => (
              <li key={item.order} className="relative">
                <span className="absolute -left-8 top-1 h-6 w-6 rounded-full bg-ink-raised border border-highlighter flex items-center justify-center font-mono text-[11px] text-highlighter">
                  {item.order}
                </span>
                <div className="rounded-xl bg-ink-raised border border-ink-line p-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="font-display text-base font-medium text-paper">{item.topic}</h3>
                    <span className="font-mono text-xs text-highlighter whitespace-nowrap">
                      {item.estimatedMinutes}m
                    </span>
                  </div>
                  <p className="text-sm text-paper-dim mt-1.5 leading-relaxed">{item.summary}</p>
                </div>
              </li>
            ))}
        </ul>
      </div>
    </div>
  );
}
