import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Timeline from "@/components/Timeline";
import {
  createDefaultProgress,
  setTopicNoteInProgress,
  setTopicStatusInProgress,
  toggleTopicFlagInProgress,
  type StudyPlanProgress,
  type TopicFlag,
  type TopicStatus,
} from "@/lib/storage";
import type { Flashcard, QuizQuestion, TimelineItem } from "@/lib/types";

const SAMPLE_ITEMS: TimelineItem[] = [
  {
    order: 1,
    topic: "Week 1: Virtual Memory",
    summary: "Paging, TLBs, and page replacement.",
    estimatedMinutes: 30,
    subtopics: ["Page tables", "LRU replacement"],
  },
  {
    order: 2,
    topic: "Week 2: Process Scheduling",
    summary: "Round robin and priority queues.",
    estimatedMinutes: 45,
  },
  {
    order: 3,
    topic: "Week 2: Deadlocks",
    summary: "Banker's algorithm and resource graphs.",
    estimatedMinutes: 25,
  },
];

const SAMPLE_FLASHCARDS: Flashcard[] = [
  { front: "TLB", back: "Translation Lookaside Buffer caches virtual-to-physical mappings." },
];

const SAMPLE_QUIZ: QuizQuestion[] = [
  {
    question: "What causes a page fault in virtual memory?",
    options: ["Page not in RAM", "CPU cache hit", "Disk spin-up", "Thread sleep"],
    correctIndex: 0,
    explanation: "A page fault occurs when a mapped page is not currently resident in RAM.",
  },
];

function StatefulTimelineHarness({
  items = SAMPLE_ITEMS,
  initialProgress = createDefaultProgress(),
  onNavigateTab = vi.fn(),
}: {
  items?: TimelineItem[];
  initialProgress?: StudyPlanProgress;
  onNavigateTab?: (tab: "timeline" | "flashcards" | "quiz") => void;
}) {
  const [progress, setProgress] = useState<StudyPlanProgress>(initialProgress);

  return (
    <Timeline
      items={items}
      progress={progress}
      flashcards={SAMPLE_FLASHCARDS}
      quiz={SAMPLE_QUIZ}
      onSetTopicStatus={(order: number, status: TopicStatus) =>
        setProgress((prev) => setTopicStatusInProgress(prev, order, status))
      }
      onToggleTopicFlag={(order: number, flag: TopicFlag) =>
        setProgress((prev) => toggleTopicFlagInProgress(prev, order, flag))
      }
      onSetTopicNote={(order: number, note: string) =>
        setProgress((prev) => setTopicNoteInProgress(prev, order, note))
      }
      onNavigateTab={onNavigateTab}
    />
  );
}

describe("Timeline interactive planner", () => {
  it("renders empty state when timeline items are missing", () => {
    render(<Timeline items={[]} />);
    expect(screen.getByText("No timeline items available")).toBeInTheDocument();
  });

  it("completes, marks in progress, undoes completion, and updates progress metrics", async () => {
    const user = userEvent.setup();
    render(<StatefulTimelineHarness />);

    expect(screen.getByText("0% complete")).toBeInTheDocument();
    expect(screen.getByText("0m / 1h 40m studied")).toBeInTheDocument();
    expect(screen.getByText("Progress by section")).toBeInTheDocument();

    // Mark second topic in progress
    const inProgressButtons = screen.getAllByRole("button", { name: "Mark in progress" });
    await user.click(inProgressButtons[1]);
    expect(screen.getByText("In progress")).toBeInTheDocument();

    // Complete first topic (30m out of 100m = 30%, 1/3 = 33%)
    const completeButtons = screen.getAllByRole("button", { name: "Mark completed" });
    await user.click(completeButtons[0]);

    expect(screen.getByText("33% complete")).toBeInTheDocument();
    expect(screen.getByText("30m / 1h 40m studied")).toBeInTheDocument();
    expect(screen.getByText("1 of 3 topics completed · 2 remaining")).toBeInTheDocument();

    // Undo completion
    await user.click(screen.getByRole("button", { name: "Undo completion" }));
    expect(screen.getByText("0% complete")).toBeInTheDocument();
  });

  it("filters by status/revision, searches topics, and resets filters", async () => {
    const user = userEvent.setup();
    render(
      <StatefulTimelineHarness
        initialProgress={{
          ...createDefaultProgress(),
          completedTopicOrders: [1],
          revisionTopicOrders: [3],
        }}
      />
    );

    await user.click(screen.getByRole("button", { name: "Completed (1)" }));
    expect(screen.getByText("Week 1: Virtual Memory")).toBeInTheDocument();
    expect(screen.queryByText("Week 2: Deadlocks")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Revision (1)" }));
    expect(screen.getByText("Week 2: Deadlocks")).toBeInTheDocument();
    expect(screen.queryByText("Week 1: Virtual Memory")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All (3)" }));
    await user.type(screen.getByLabelText("Search topics"), "Nonexistent XYZ");
    expect(screen.getByText("No matching topics")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getByText("Week 1: Virtual Memory")).toBeInTheDocument();
    expect(screen.getByText("Week 2: Deadlocks")).toBeInTheDocument();
  });

  it("expands topic details, shows subtopics/related items, toggles flags, and saves notes", async () => {
    const user = userEvent.setup();
    const onNavigateTab = vi.fn();
    render(<StatefulTimelineHarness onNavigateTab={onNavigateTab} />);

    const detailButtons = screen.getAllByRole("button", { name: "Details" });
    await user.click(detailButtons[0]);

    expect(screen.getByText("Page tables")).toBeInTheDocument();
    expect(screen.getByText("Related flashcards (1)")).toBeInTheDocument();
    expect(screen.getByText("Related quiz questions (1)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Flag for revision" }));
    expect(screen.getByText("Revision (1)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Mark as difficult" }));
    expect(screen.getByText("Difficult")).toBeInTheDocument();

    const notesBox = screen.getByLabelText("Notes for Week 1: Virtual Memory");
    await user.type(notesBox, "Check TLB hit rate formula");
    expect(notesBox).toHaveValue("Check TLB hit rate formula");

    await user.click(screen.getByRole("button", { name: "Study flashcards →" }));
    expect(onNavigateTab).toHaveBeenCalledWith("flashcards");
  });
});
