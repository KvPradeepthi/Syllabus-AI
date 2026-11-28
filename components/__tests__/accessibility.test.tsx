import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import { ActivityCalendar } from "@/components/AnalyticsCharts";
import Quiz from "@/components/Quiz";
import SavedWorkspace from "@/components/SavedWorkspace";
import UploadZone from "@/components/UploadZone";
import { ConfirmationDialog, Dropdown, FileUpload } from "@/components/ui";
import { resetStudyStoreCacheForTests } from "@/hooks/useStudyStore";
import { createDefaultProgress, type StoredStudyPlan } from "@/lib/storage";

describe("Phase 13 Accessibility", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetStudyStoreCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("provides a skip-to-main-content link targeting the main landmark", () => {
    render(<Home />);
    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
  });

  it("gives custom icon Dropdown triggers an accessible label and supports FileUpload descriptions", () => {
    render(
      <div>
        <Dropdown
          triggerLabel="More actions"
          trigger={<span aria-hidden="true">⋮</span>}
          items={[{ id: "one", label: "Option A", onSelect: () => {} }]}
        />
        <FileUpload
          label="Drop syllabus"
          description="PDF or TXT up to 4 MB"
          onFileSelect={() => {}}
        />
      </div>
    );

    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();

    const dropButton = screen.getByRole("button", { name: "Drop syllabus" });
    const describedById = dropButton.getAttribute("aria-describedby");
    expect(describedById).toBeTruthy();
    expect(document.getElementById(describedById!)).toHaveTextContent("PDF or TXT up to 4 MB");

    const hiddenFileInput = dropButton.querySelector('input[type="file"]');
    expect(hiddenFileInput).toHaveAttribute("tabindex", "-1");
    expect(hiddenFileInput).toHaveAttribute("aria-hidden", "true");
  });

  it("links UploadZone error messages via aria-describedby and aria-invalid", async () => {
    const user = userEvent.setup();
    render(
      <UploadZone
        onSubmitFile={() => {}}
        onSubmitText={() => {}}
        loading={false}
        error="Generation failed"
      />
    );

    await user.click(screen.getByRole("button", { name: "Paste text" }));
    const textarea = screen.getByLabelText("Paste lecture notes or syllabus text");
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    const errorEl = screen.getByRole("alert");
    expect(textarea.getAttribute("aria-describedby")).toContain(errorEl.id);
  });

  it("supports arrow-key navigation in Quiz radiogroup and exposes practice correctness in aria-label", async () => {
    const user = userEvent.setup();
    render(
      <Quiz
        isActive
        questions={[
          {
            question: "Which structure uses FIFO?",
            options: ["Queue", "Stack"],
            correctIndex: 0,
            explanation: "Queues are FIFO.",
          },
        ]}
      />
    );

    const opt0 = screen.getByRole("radio", { name: "Queue" });
    const opt1 = screen.getByRole("radio", { name: "Stack" });

    opt0.focus();
    expect(opt0).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(opt1).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(opt0).toHaveFocus();

    // Selecting wrong option in practice mode communicates correctness via aria-describedby without breaking option name
    await user.click(opt1);
    const queueRadio = screen.getByRole("radio", { name: "Queue" });
    const stackRadio = screen.getByRole("radio", { name: "Stack" });
    expect(document.getElementById(queueRadio.getAttribute("aria-describedby")!)).toHaveTextContent(
      "Correct answer"
    );
    expect(document.getElementById(stackRadio.getAttribute("aria-describedby")!)).toHaveTextContent(
      "Selected, incorrect"
    );
  });

  it("uses roving tabindex and arrow navigation on the 28-day ActivityCalendar", async () => {
    const user = userEvent.setup();
    const days = Array.from({ length: 28 }, (_, i) => ({
      dateKey: `2026-11-${String(i + 1).padStart(2, "0")}`,
      label: `Nov ${i + 1}`,
      total: i === 27 ? 2 : 0,
      topicsCompleted: 0,
      flashcardsReviewed: i === 27 ? 2 : 0,
      quizzesCompleted: 0,
    }));

    render(
      <ActivityCalendar
        calendar={{
          days,
          totalEvents: 2,
          activeDays: 1,
          maxDayTotal: 2,
        }}
      />
    );

    const cells = screen.getAllByRole("gridcell");
    expect(cells).toHaveLength(28);
    expect(cells.filter((c) => c.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(cells[27]).toHaveAttribute("tabindex", "0");

    cells[27].focus();
    await user.keyboard("{ArrowLeft}");
    expect(cells[26]).toHaveFocus();
    expect(cells[26]).toHaveAttribute("tabindex", "0");
    expect(cells[27]).toHaveAttribute("tabindex", "-1");
  });

  it("gives SavedWorkspace external links descriptive accessible names and labeled clear button", async () => {
    const user = userEvent.setup();
    const progress = createDefaultProgress();
    progress.materials = [
      {
        id: "m1",
        planId: "p1",
        topicOrder: 1,
        title: "Raft Paper",
        url: "https://raft.github.io/raft.pdf",
        description: "Consensus reference",
        category: "Article",
        createdAt: "2026-11-28T08:00:00.000Z",
        updatedAt: "2026-11-28T08:00:00.000Z",
      },
    ];
    const plan: StoredStudyPlan = {
      id: "p1",
      createdAt: "2026-11-28T08:00:00.000Z",
      updatedAt: "2026-11-28T08:00:00.000Z",
      suite: {
        subject: "Distributed Systems",
        timeline: [{ order: 1, topic: "Raft", summary: "Consensus", estimatedMinutes: 30 }],
        flashcards: [],
        quiz: [],
      },
      progress,
    };

    render(
      <SavedWorkspace
        hydrated
        plans={[plan]}
        activePlan={plan}
        onBackToDashboard={() => {}}
        onGenerateNew={() => {}}
        onNavigateToTarget={() => {}}
        onSaveTopicNote={() => {}}
        onDeleteTopicNote={() => {}}
        onRemoveBookmark={() => {}}
        onSaveMaterial={() => {}}
        onDeleteMaterial={() => {}}
      />
    );

    expect(
      screen.getByRole("link", { name: "Open link: Raft Paper (opens in new tab)" })
    ).toBeInTheDocument();

    const search = screen.getByLabelText("Search saved workspace");
    await user.type(search, "Raft");
    const clearBtn = screen.getByRole("button", { name: "Clear search" });
    await user.click(clearBtn);
    expect(search).toHaveValue("");
  });

  it("renders ConfirmationDialog with single clean description and Escape support", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <ConfirmationDialog
        open
        title="Delete item?"
        description="This item will be removed."
        onCancel={onCancel}
        onConfirm={() => {}}
      />
    );

    expect(screen.getAllByText("This item will be removed.")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
