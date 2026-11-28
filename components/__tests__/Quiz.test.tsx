import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Quiz from "@/components/Quiz";
import type { QuizAttemptRecord } from "@/lib/quiz-engine";
import type { QuizQuestion, TimelineItem } from "@/lib/types";

const SAMPLE_TIMELINE: TimelineItem[] = [
  {
    order: 1,
    topic: "Raft Consensus",
    summary: "Leader election and log replication.",
    estimatedMinutes: 30,
  },
  {
    order: 2,
    topic: "Virtual Memory",
    summary: "Paging and TLB caching.",
    estimatedMinutes: 35,
  },
];

const SAMPLE_QUESTIONS: QuizQuestion[] = [
  {
    question: "What does Raft elect?",
    options: ["A leader", "A broker", "A compiler", "A router"],
    correctIndex: 0,
    explanation: "Raft elects a single leader.",
  },
  {
    question: "What does a TLB cache?",
    options: ["Page translations", "Disk sectors", "TCP sockets", "Audio frames"],
    correctIndex: 0,
    explanation: "",
  },
  {
    question: "Which scheduling policy prevents starvation?",
    options: ["Aging", "Pure LIFO", "Random drop", "Spin lock"],
    correctIndex: 0,
    explanation: "Aging gradually raises priority of waiting jobs.",
  },
];

function StatefulQuizHarness({
  questions = SAMPLE_QUESTIONS,
  initialHistory = [],
  onNavigateToTimeline = vi.fn(),
  onNavigateToFlashcards = vi.fn(),
}: {
  questions?: QuizQuestion[];
  initialHistory?: QuizAttemptRecord[];
  onNavigateToTimeline?: () => void;
  onNavigateToFlashcards?: () => void;
}) {
  const [history, setHistory] = useState<QuizAttemptRecord[]>(initialHistory);

  return (
    <Quiz
      questions={questions}
      history={history}
      timeline={SAMPLE_TIMELINE}
      onSubmitAttempt={(attempt) => setHistory((prev) => [attempt, ...prev])}
      onNavigateToTimeline={onNavigateToTimeline}
      onNavigateToFlashcards={onNavigateToFlashcards}
    />
  );
}

describe("Quiz assessment experience", () => {
  it("renders empty state when there are no quiz questions", () => {
    render(<Quiz questions={[]} />);
    expect(screen.getByText("No quiz questions available")).toBeInTheDocument();
  });

  it("supports one-question navigation, review flagging, and immediate practice feedback", async () => {
    const user = userEvent.setup();
    render(<StatefulQuizHarness />);

    expect(screen.getByText("Question 1 / 3")).toBeInTheDocument();
    expect(screen.getByText("What does Raft elect?")).toBeInTheDocument();

    // Practice mode gives immediate feedback and allows changing answer before submit
    await user.click(screen.getByRole("radio", { name: "A broker" }));
    expect(screen.getByRole("status")).toHaveTextContent("Incorrect");
    expect(screen.getByRole("status")).toHaveTextContent("Raft elects a single leader.");

    await user.click(screen.getByRole("radio", { name: "A leader" }));
    expect(screen.getByRole("status")).toHaveTextContent("Correct");

    // Mark for review and navigate to Q2
    await user.click(screen.getByRole("button", { name: "Mark for review" }));
    expect(screen.getByRole("button", { name: "Unmark review" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next →" }));
    expect(screen.getByText("Question 2 / 3")).toBeInTheDocument();
    expect(screen.getByText("What does a TLB cache?")).toBeInTheDocument();

    // Jump directly to Q3 via navigator
    await user.click(screen.getByRole("button", { name: /Question 3/i }));
    expect(screen.getByText("Question 3 / 3")).toBeInTheDocument();
  });

  it("hides feedback in Exam mode, preserves answers across mode switches, and confirms submission", async () => {
    const user = userEvent.setup();
    render(<StatefulQuizHarness />);

    // Select an answer in Practice, then switch to Exam mode -> answer is preserved, feedback hidden
    await user.click(screen.getByRole("radio", { name: "A leader" }));
    await user.click(screen.getByRole("button", { name: "Exam mode" }));

    expect(screen.queryByText("Raft elects a single leader.")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "A leader" })).toHaveAttribute("aria-checked", "true");

    // Answer Q2 incorrectly, leave Q3 unanswered
    await user.click(screen.getByRole("button", { name: "Next →" }));
    await user.click(screen.getByRole("radio", { name: "Disk sectors" }));

    // Exam mode requires confirmation before grading
    await user.click(screen.getByRole("button", { name: "Submit exam" }));
    const dialog = screen.getByRole("dialog", { name: "Submit exam?" });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getAllByText(/1 unanswered/i).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: "Confirm submission" }));

    // Results screen: 1/3 correct (33%), 1 incorrect, 1 unanswered
    expect(screen.getByText("1 / 3 correct (33%)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry incorrect (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry unanswered (1)" })).toBeInTheDocument();
    expect(screen.getByText("Attempt history & analytics")).toBeInTheDocument();
    // Only 1 attempt -> no trend card yet
    expect(screen.queryByText("Trend")).not.toBeInTheDocument();
  });

  it("supports retry incorrect, retry unanswered, shuffle, and multi-attempt analytics", async () => {
    const user = userEvent.setup();
    render(<StatefulQuizHarness />);

    // Attempt 1: answer Q1 wrong, Q2 right, Q3 unanswered -> submit
    await user.click(screen.getByRole("radio", { name: "A broker" }));
    await user.click(screen.getByRole("button", { name: "Next →" }));
    await user.click(screen.getByRole("radio", { name: "Page translations" }));
    await user.click(screen.getByRole("button", { name: "Submit quiz" }));

    expect(screen.getByText("1 / 3 correct (33%)")).toBeInTheDocument();

    // Retry incorrect (only Q1!)
    await user.click(screen.getByRole("button", { name: "Retry incorrect (1)" }));
    expect(screen.getByText("Question 1 / 1")).toBeInTheDocument();
    expect(screen.getByText("What does Raft elect?")).toBeInTheDocument();

    // Attempt 2: answer correctly -> submit -> now 2 attempts exist, Trend card appears!
    await user.click(screen.getByRole("radio", { name: "A leader" }));
    await user.click(screen.getByRole("button", { name: "Submit quiz" }));

    expect(screen.getByText("1 / 1 correct (100%)")).toBeInTheDocument();
    expect(screen.getByText("2 attempts")).toBeInTheDocument();
    expect(screen.getByText("+67%")).toBeInTheDocument();
    expect(screen.getByText("improving")).toBeInTheDocument();

    // Retry entire quiz and shuffle
    await user.click(screen.getByRole("button", { name: "Retry quiz" }));
    await user.click(screen.getByRole("button", { name: "Shuffle" }));
    expect(screen.getByText("Question 1 / 1")).toBeInTheDocument();
  });

  it("handles zero questions safely, blocks rapid double submission, and pauses timer when inactive", () => {
    const onSubmitAttempt = vi.fn();
    const { rerender } = render(<Quiz questions={[]} onSubmitAttempt={onSubmitAttempt} />);
    expect(screen.getByText("No quiz questions available")).toBeInTheDocument();

    vi.useFakeTimers();
    try {
      rerender(
        <Quiz
          key="active-quiz"
          questions={[SAMPLE_QUESTIONS[0]]}
          timeline={SAMPLE_TIMELINE}
          isActive={false}
          onSubmitAttempt={onSubmitAttempt}
        />
      );
      vi.advanceTimersByTime(4000);
      expect(screen.getByText("Time: 0s")).toBeInTheDocument();

      rerender(
        <Quiz
          key="active-quiz"
          questions={[SAMPLE_QUESTIONS[0]]}
          timeline={SAMPLE_TIMELINE}
          isActive
          onSubmitAttempt={onSubmitAttempt}
        />
      );
      const submitBtn = screen.getByRole("button", { name: "Submit quiz" });
      fireEvent.click(submitBtn);
      fireEvent.click(submitBtn);
      expect(onSubmitAttempt).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
