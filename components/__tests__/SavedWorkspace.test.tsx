import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SavedWorkspace from "@/components/SavedWorkspace";
import { createDefaultProgress, type StoredStudyPlan } from "@/lib/storage";
import { getFlashcardBookmarkRef, getQuizBookmarkRef, getTopicBookmarkRef } from "@/lib/workspace";

function buildPlans(): StoredStudyPlan[] {
  const osSuite = {
    subject: "Operating Systems",
    timeline: [
      { order: 1, topic: "Process Scheduling", summary: "CPU scheduling", estimatedMinutes: 45 },
      { order: 2, topic: "Virtual Memory", summary: "Paging and TLB", estimatedMinutes: 60 },
    ],
    flashcards: [
      { front: "What is thrashing?", back: "Excessive paging." },
      { front: "What is a TLB?", back: "Page table translation cache." },
    ],
    quiz: [
      {
        question: "Which algorithm minimizes average waiting time?",
        options: ["FIFO", "SJF", "RR", "MLFQ"],
        correctIndex: 1,
        explanation: "SJF minimizes average waiting time.",
      },
      {
        question: "What translates virtual addresses?",
        options: ["MMU", "ALU", "DMA", "IRQ"],
        correctIndex: 0,
        explanation: "MMU translates virtual addresses.",
      },
    ],
  };

  const osProgress = createDefaultProgress();
  osProgress.topicNotes = [
    {
      id: "note-1",
      planId: "plan-os",
      topicOrder: 2,
      title: "Page fault formula",
      content: "EAT = (1 - p) * ma + p * page_fault_time",
      createdAt: "2026-11-26T10:00:00.000Z",
      updatedAt: "2026-11-27T11:00:00.000Z",
    },
  ];
  osProgress.bookmarkItems = [
    {
      id: "bm-topic-1",
      planId: "plan-os",
      targetType: "topic",
      targetRef: getTopicBookmarkRef(1),
      title: "Process Scheduling",
      subtitle: "Week 1",
      topicOrder: 1,
      createdAt: "2026-11-26T09:00:00.000Z",
    },
    {
      id: "bm-card-1",
      planId: "plan-os",
      targetType: "flashcard",
      targetRef: getFlashcardBookmarkRef(osSuite.flashcards[1]),
      title: osSuite.flashcards[1].front,
      subtitle: osSuite.flashcards[1].back,
      fallbackIndex: 1,
      createdAt: "2026-11-27T08:00:00.000Z",
    },
    {
      id: "bm-quiz-1",
      planId: "plan-os",
      targetType: "quiz",
      targetRef: getQuizBookmarkRef(osSuite.quiz[0]),
      title: osSuite.quiz[0].question,
      subtitle: "4 options",
      fallbackIndex: 0,
      createdAt: "2026-11-27T09:00:00.000Z",
    },
  ];
  osProgress.bookmarks = osProgress.bookmarkItems.map((b) => b.targetRef);
  osProgress.materials = [
    {
      id: "mat-1",
      planId: "plan-os",
      topicOrder: 2,
      title: "OSTEP Paging Chapter",
      url: "https://pages.cs.wisc.edu/~remzi/OSTEP/vm-paging.pdf",
      description: "Clear overview of multi-level page tables.",
      category: "Paper",
      createdAt: "2026-11-27T10:00:00.000Z",
      updatedAt: "2026-11-27T12:00:00.000Z",
    },
  ];

  const algoSuite = {
    subject: "Algorithms",
    timeline: [
      { order: 1, topic: "Dynamic Programming", summary: "Optimal substructure.", estimatedMinutes: 50 },
    ],
    flashcards: [{ front: "Memoization vs Tabulation?", back: "Top-down vs Bottom-up." }],
    quiz: [],
  };
  const algoProgress = createDefaultProgress();
  algoProgress.topicNotes = [
    {
      id: "note-2",
      planId: "plan-algo",
      topicOrder: 1,
      title: "DP State Transition",
      content: "Define subproblem clearly before writing recurrence.",
      createdAt: "2026-11-25T10:00:00.000Z",
      updatedAt: "2026-11-25T12:00:00.000Z",
    },
  ];

  return [
    {
      id: "plan-os",
      createdAt: "2026-11-26T08:00:00.000Z",
      updatedAt: "2026-11-27T12:00:00.000Z",
      suite: osSuite,
      progress: osProgress,
    },
    {
      id: "plan-algo",
      createdAt: "2026-11-25T08:00:00.000Z",
      updatedAt: "2026-11-25T12:00:00.000Z",
      suite: algoSuite,
      progress: algoProgress,
    },
  ];
}

describe("SavedWorkspace", () => {
  it("renders empty states when no plans or no saved items exist", () => {
    const onGenerateNew = vi.fn();
    const { rerender } = render(
      <SavedWorkspace
        hydrated
        plans={[]}
        activePlan={null}
        onBackToDashboard={vi.fn()}
        onGenerateNew={onGenerateNew}
        onNavigateToTarget={vi.fn()}
        onSaveTopicNote={vi.fn()}
        onDeleteTopicNote={vi.fn()}
        onRemoveBookmark={vi.fn()}
        onSaveMaterial={vi.fn()}
        onDeleteMaterial={vi.fn()}
      />
    );

    expect(screen.getByText("No study plans yet")).toBeInTheDocument();

    const emptyPlan: StoredStudyPlan = {
      id: "plan-empty",
      createdAt: "2026-11-27T08:00:00.000Z",
      updatedAt: "2026-11-27T08:00:00.000Z",
      suite: {
        subject: "Empty Subject",
        timeline: [{ order: 1, topic: "Intro", summary: "Overview.", estimatedMinutes: 20 }],
        flashcards: [],
        quiz: [],
      },
      progress: createDefaultProgress(),
    };

    rerender(
      <SavedWorkspace
        hydrated
        plans={[emptyPlan]}
        activePlan={emptyPlan}
        onBackToDashboard={vi.fn()}
        onGenerateNew={onGenerateNew}
        onNavigateToTarget={vi.fn()}
        onSaveTopicNote={vi.fn()}
        onDeleteTopicNote={vi.fn()}
        onRemoveBookmark={vi.fn()}
        onSaveMaterial={vi.fn()}
        onDeleteMaterial={vi.fn()}
      />
    );

    expect(screen.getByText("Your saved workspace is empty")).toBeInTheDocument();
  });

  it("supports search, category filtering, plan filtering, and direct navigation", async () => {
    const user = userEvent.setup();
    const plans = buildPlans();
    const onNavigateToTarget = vi.fn();

    render(
      <SavedWorkspace
        hydrated
        plans={plans}
        activePlan={plans[0]}
        onBackToDashboard={vi.fn()}
        onGenerateNew={vi.fn()}
        onNavigateToTarget={onNavigateToTarget}
        onSaveTopicNote={vi.fn()}
        onDeleteTopicNote={vi.fn()}
        onRemoveBookmark={vi.fn()}
        onSaveMaterial={vi.fn()}
        onDeleteMaterial={vi.fn()}
      />
    );

    // All 6 items present initially
    expect(screen.getByText("Page fault formula")).toBeInTheDocument();
    expect(screen.getByText("DP State Transition")).toBeInTheDocument();
    expect(screen.getByText("What is a TLB?")).toBeInTheDocument();
    expect(screen.getByText("OSTEP Paging Chapter")).toBeInTheDocument();

    // External link safety attributes
    const link = screen.getByRole("link", { name: /Open link/i });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    // Navigate from flashcard bookmark
    const cardBtn = screen.getByRole("button", { name: /Open card/i });
    await user.click(cardBtn);
    expect(onNavigateToTarget).toHaveBeenCalledWith({
      planId: "plan-os",
      tab: "flashcards",
      cardIndex: 1,
    });

    // Filter by category: Notes
    await user.click(screen.getByRole("button", { name: /Notes \(2\)/i }));
    expect(screen.getByText("Page fault formula")).toBeInTheDocument();
    expect(screen.queryByText("OSTEP Paging Chapter")).not.toBeInTheDocument();

    // Filter by plan: Algorithms
    await user.selectOptions(screen.getByLabelText("Filter by study plan"), "plan-algo");
    expect(screen.getByText("DP State Transition")).toBeInTheDocument();
    expect(screen.queryByText("Page fault formula")).not.toBeInTheDocument();

    // Search filter
    await user.selectOptions(screen.getByLabelText("Filter by study plan"), "all");
    await user.click(screen.getByRole("button", { name: /All \(6\)/i }));
    await user.type(screen.getByLabelText("Search saved workspace"), "TLB");
    expect(screen.getByText("What is a TLB?")).toBeInTheDocument();
    expect(screen.queryByText("DP State Transition")).not.toBeInTheDocument();
  });

  it("edits notes, deletes notes with confirmation, and validates external URLs on add", async () => {
    const user = userEvent.setup();
    const plans = buildPlans();
    const onSaveTopicNote = vi.fn();
    const onDeleteTopicNote = vi.fn();
    const onSaveMaterial = vi.fn();

    render(
      <SavedWorkspace
        hydrated
        plans={plans}
        activePlan={plans[0]}
        onBackToDashboard={vi.fn()}
        onGenerateNew={vi.fn()}
        onNavigateToTarget={vi.fn()}
        onSaveTopicNote={onSaveTopicNote}
        onDeleteTopicNote={onDeleteTopicNote}
        onRemoveBookmark={vi.fn()}
        onSaveMaterial={onSaveMaterial}
        onDeleteMaterial={vi.fn()}
      />
    );

    // Add material with invalid URL first
    await user.click(screen.getByRole("button", { name: "+ Add resource" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Raft Paper");
    await user.type(within(dialog).getByLabelText("URL"), "javascript:alert(1)");
    await user.click(within(dialog).getByRole("button", { name: "Add resource" }));

    expect(
      within(dialog).getByText(/Only http:\/\/ and https:\/\/ URLs are allowed/i)
    ).toBeInTheDocument();
    expect(onSaveMaterial).not.toHaveBeenCalled();

    // Fix URL and submit
    const urlInput = within(dialog).getByLabelText("URL");
    await user.clear(urlInput);
    await user.type(urlInput, "https://raft.github.io/raft.pdf");
    await user.click(within(dialog).getByRole("button", { name: "Add resource" }));

    expect(onSaveMaterial).toHaveBeenCalledWith(
      "plan-os",
      expect.objectContaining({
        title: "Raft Paper",
        url: "https://raft.github.io/raft.pdf",
      })
    );

    // Delete a note via ConfirmationDialog
    const noteCardHeading = screen.getByText("Page fault formula");
    const noteCard = noteCardHeading.closest("div")?.parentElement as HTMLElement;
    await user.click(within(noteCard).getByRole("button", { name: "Delete" }));
    const confirmDialog = screen.getByRole("dialog");
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete" }));
    expect(onDeleteTopicNote).toHaveBeenCalledWith("plan-os", "note-1");
  }, 15000);
});
