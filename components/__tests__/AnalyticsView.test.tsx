import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnalyticsView from "@/components/AnalyticsView";
import { scoreQuizAttempt } from "@/lib/quiz-engine";
import {
  createDefaultProgress,
  type StoredStudyPlan,
  type StudyActivityEvent,
} from "@/lib/storage";

function makePlan(id: string, subject: string): StoredStudyPlan {
  return {
    id,
    createdAt: "2026-11-26T10:00:00.000Z",
    updatedAt: "2026-11-27T10:00:00.000Z",
    suite: {
      subject,
      timeline: [
        { order: 1, topic: "Raft Consensus", summary: "Leader election.", estimatedMinutes: 30 },
        { order: 2, topic: "Paxos", summary: "Quorums.", estimatedMinutes: 40 },
      ],
      flashcards: [{ front: "Raft", back: "Consensus protocol." }],
      quiz: [
        {
          question: "What does Raft elect?",
          options: ["Leader", "Client", "Proxy", "Socket"],
          correctIndex: 0,
          explanation: "Leader.",
        },
      ],
    },
    progress: createDefaultProgress(),
  };
}

describe("AnalyticsView", () => {
  it("renders empty analytics state when no plans exist", async () => {
    const user = userEvent.setup();
    const onGenerateNew = vi.fn();

    render(
      <AnalyticsView
        hydrated={true}
        plans={[]}
        activePlan={null}
        activityLog={[]}
        onBackToDashboard={vi.fn()}
        onGenerateNew={onGenerateNew}
        onOpenPlanSection={vi.fn()}
      />
    );

    expect(screen.getByText("No study analytics available yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Generate study plan" }));
    expect(onGenerateNew).toHaveBeenCalledTimes(1);
  });

  it("supports global vs individual scope switching, displays activity heatmap, and triggers insight actions", async () => {
    const user = userEvent.setup();
    const onOpenPlanSection = vi.fn();

    const planA = makePlan("plan-a", "Distributed Systems");
    planA.progress.completedTopicOrders = [1];
    planA.progress.difficultTopicOrders = [1];
    planA.progress.quizHistory = [
      scoreQuizAttempt({
        id: "q2",
        questions: planA.suite.quiz,
        questionIndices: [0],
        answers: [0],
        mode: "practice",
        completedAt: "2026-11-27T11:00:00.000Z",
      }),
      scoreQuizAttempt({
        id: "q1",
        questions: planA.suite.quiz,
        questionIndices: [0],
        answers: [1],
        mode: "practice",
        completedAt: "2026-11-27T09:00:00.000Z",
      }),
    ];

    const planB = makePlan("plan-b", "Databases");

    const activityLog: StudyActivityEvent[] = [
      {
        id: "a1",
        planId: "plan-a",
        type: "topic_completed",
        timestamp: new Date().toISOString(),
        refKey: "topic:1",
      },
    ];

    render(
      <AnalyticsView
        hydrated={true}
        plans={[planA, planB]}
        activePlan={planA}
        activityLog={activityLog}
        onBackToDashboard={vi.fn()}
        onGenerateNew={vi.fn()}
        onOpenPlanSection={onOpenPlanSection}
      />
    );

    expect(screen.getByText("Global scope")).toBeInTheDocument();
    expect(screen.getByText("1 events")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Quiz accuracy trend/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Topic analysis covers all 2 attempted questions with reliable topic matches\./i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start due revision" }));
    expect(onOpenPlanSection).toHaveBeenCalledWith("plan-a", "flashcards");

    // Switch to Databases scope -> 0 quiz attempts, 0 activity events
    await user.selectOptions(screen.getByLabelText("Analytics scope"), "plan-b");
    expect(screen.getByText("Plan: Databases")).toBeInTheDocument();
    expect(screen.getByText("No recorded study activity yet")).toBeInTheDocument();
    expect(
      screen.getByText(/No attempted quiz questions recorded yet/i)
    ).toBeInTheDocument();
  });
});
