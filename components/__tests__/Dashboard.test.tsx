import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Dashboard from "@/components/Dashboard";
import { createDefaultProgress, type StoredStudyPlan } from "@/lib/storage";

function makePlan(
  id: string,
  subject: string,
  overrides?: Partial<StoredStudyPlan["progress"]>
): StoredStudyPlan {
  return {
    id,
    createdAt: "2026-11-27T10:00:00.000Z",
    updatedAt: "2026-11-27T10:00:00.000Z",
    suite: {
      subject,
      modelUsed: "gemini-3.8-flash",
      timeline: [
        { order: 1, topic: "Topic 1", summary: "Summary 1", estimatedMinutes: 30 },
        { order: 2, topic: "Topic 2", summary: "Summary 2", estimatedMinutes: 45 },
      ],
      flashcards: [
        { front: "Q1", back: "A1" },
        { front: "Q2", back: "A2" },
        { front: "Q3", back: "A3" },
      ],
      quiz: [
        {
          question: "Q?",
          options: ["A", "B", "C", "D"],
          correctIndex: 0,
          explanation: "Because A.",
        },
      ],
    },
    progress: {
      ...createDefaultProgress(),
      ...overrides,
    },
  };
}

describe("Dashboard", () => {
  it("renders a clean empty state without fabricated plans or quiz metrics", async () => {
    const user = userEvent.setup();
    const onGenerateNew = vi.fn();

    render(
      <Dashboard
        hydrated={true}
        plans={[]}
        activePlan={null}
        storageWarning={null}
        onGenerateNew={onGenerateNew}
        onOpenPlan={vi.fn()}
        onDeletePlan={vi.fn()}
      />
    );

    expect(screen.getByText("No active study plan")).toBeInTheDocument();
    expect(screen.queryByText("Recent study plans")).not.toBeInTheDocument();
    expect(screen.queryByText("Quiz performance")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue learning" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Generate new study plan" }));
    expect(onGenerateNew).toHaveBeenCalledTimes(1);
  });

  it("derives real overview metrics and hides quiz performance until quiz data exists", () => {
    const planA = makePlan("p1", "Operating Systems", {
      completedTopicOrders: [1],
    });
    const planB = makePlan("p2", "Databases", {
      completedTopicOrders: [1, 2],
    });

    const { rerender } = render(
      <Dashboard
        hydrated={true}
        plans={[planA, planB]}
        activePlan={planA}
        storageWarning={null}
        onGenerateNew={vi.fn()}
        onOpenPlan={vi.fn()}
        onDeletePlan={vi.fn()}
      />
    );

    // 2 plans, 3 of 4 topics completed (75%), 1 remaining, 6 flashcards
    expect(screen.getByText("2 saved plans")).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("1 remaining")).toBeInTheDocument();
    expect(screen.getByText("6")).toBeInTheDocument();
    expect(screen.queryByText("Quiz performance")).not.toBeInTheDocument();

    // Now add a real quiz result to planA
    const planAWithQuiz = makePlan("p1", "Operating Systems", {
      completedTopicOrders: [1],
      quizResult: { score: 4, total: 5, completedAt: "2026-11-27T12:00:00.000Z" },
    });

    rerender(
      <Dashboard
        hydrated={true}
        plans={[planAWithQuiz, planB]}
        activePlan={planAWithQuiz}
        storageWarning={null}
        onGenerateNew={vi.fn()}
        onOpenPlan={vi.fn()}
        onDeletePlan={vi.fn()}
      />
    );

    expect(screen.getByText("Quiz performance")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("Latest: 4/5 correct")).toBeInTheDocument();
  });

  it("navigates via quick actions and confirms plan deletion", async () => {
    const user = userEvent.setup();
    const onOpenPlan = vi.fn();
    const onDeletePlan = vi.fn();

    const planA = makePlan("p1", "Compilers");
    const planB = makePlan("p2", "Networks");

    render(
      <Dashboard
        hydrated={true}
        plans={[planA, planB]}
        activePlan={planA}
        storageWarning={null}
        onGenerateNew={vi.fn()}
        onOpenPlan={onOpenPlan}
        onDeletePlan={onDeletePlan}
      />
    );

    await user.click(screen.getByRole("button", { name: /Review flashcards/i }));
    expect(onOpenPlan).toHaveBeenCalledWith("p1", "flashcards");

    await user.click(screen.getByRole("button", { name: /Take a quiz/i }));
    expect(onOpenPlan).toHaveBeenCalledWith("p1", "quiz");

    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpenPlan).toHaveBeenCalledWith("p2", "timeline");

    await user.click(screen.getByRole("button", { name: "Delete Networks" }));
    expect(screen.getByRole("dialog", { name: "Delete study plan?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete plan" }));
    expect(onDeletePlan).toHaveBeenCalledWith("p2");
  });
});
