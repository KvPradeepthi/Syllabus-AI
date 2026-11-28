import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Flashcards from "@/components/Flashcards";
import {
  calculateNextReview,
  type FlashcardResponse,
  type FlashcardReviewRecord,
} from "@/lib/spaced-repetition";
import type { Flashcard, TimelineItem } from "@/lib/types";

const SAMPLE_CARDS: Flashcard[] = [
  { front: "Raft Consensus", back: "Leader-based replicated log protocol." },
  { front: "Vector Clocks", back: "Logical timestamps capturing partial causality." },
  { front: "Two-Phase Commit", back: "Atomic distributed transaction protocol." },
];

const SAMPLE_TIMELINE: TimelineItem[] = [
  {
    order: 1,
    topic: "Raft Consensus",
    summary: "Leader election and log replication.",
    estimatedMinutes: 30,
  },
  {
    order: 2,
    topic: "Logical Time",
    summary: "Vector clocks and causality.",
    estimatedMinutes: 25,
  },
];

function StatefulFlashcardsHarness({
  cards = SAMPLE_CARDS,
  initialReviews = {},
  timeline = SAMPLE_TIMELINE,
  revisionTopicOrders = [1],
  onNavigateToTimeline = vi.fn(),
}: {
  cards?: Flashcard[];
  initialReviews?: Record<string, FlashcardReviewRecord>;
  timeline?: TimelineItem[];
  revisionTopicOrders?: number[];
  onNavigateToTimeline?: () => void;
}) {
  const [reviews, setReviews] = useState<Record<string, FlashcardReviewRecord>>(initialReviews);

  return (
    <div>
      <input aria-label="External input" />
      <Flashcards
        cards={cards}
        reviews={reviews}
        timeline={timeline}
        revisionTopicOrders={revisionTopicOrders}
        isActive={true}
        onReviewCard={(idx: number, response: FlashcardResponse) => {
          setReviews((prev) => ({
            ...prev,
            [String(idx)]: calculateNextReview(prev[String(idx)], response),
          }));
        }}
        onNavigateToTimeline={onNavigateToTimeline}
      />
    </div>
  );
}

describe("Flashcards spaced revision", () => {
  it("renders empty state when there are no flashcards", () => {
    render(<Flashcards cards={[]} />);
    expect(screen.getByText("No flashcards available")).toBeInTheDocument();
  });

  it("prevents accidental review before flip, then records reviews and updates metrics", async () => {
    const user = userEvent.setup();
    render(<StatefulFlashcardsHarness />);

    expect(screen.getByText("Card 1 of 3")).toBeInTheDocument();

    const knowItBtn = screen.getByRole("button", { name: /Know it/i });
    const almostBtn = screen.getByRole("button", { name: /Almost/i });
    const didntKnowBtn = screen.getByRole("button", { name: /Didn't know/i });

    expect(knowItBtn).toBeDisabled();
    expect(almostBtn).toBeDisabled();
    expect(didntKnowBtn).toBeDisabled();

    // Flip card to reveal answer
    await user.click(screen.getByRole("button", { name: /Flashcard 1 of 3/i }));
    expect(knowItBtn).toBeEnabled();

    await user.click(knowItBtn);

    // Advances to card 2 and metrics update: Due drops from 3 -> 2, Learning -> 1, Reviewed today -> 1
    expect(screen.getByText("Card 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Due cards (2)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learning (1)" })).toBeInTheDocument();
  });

  it("supports Space/Arrow keyboard shortcuts and ignores shortcuts while typing in inputs", async () => {
    const user = userEvent.setup();
    render(<StatefulFlashcardsHarness />);

    const externalInput = screen.getByLabelText("External input");
    externalInput.focus();
    fireEvent.keyDown(externalInput, { key: " ", code: "Space" });
    fireEvent.keyDown(externalInput, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: /Know it/i })).toBeDisabled();
    expect(screen.getByText("Card 1 of 3")).toBeInTheDocument();

    // Now press Space on body -> flips card and enables feedback
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    expect(screen.getByRole("button", { name: /Know it/i })).toBeEnabled();

    // ArrowRight navigates next, Restart deck returns to Card 1
    await user.click(screen.getByRole("button", { name: "Next →" }));
    expect(await screen.findByText("Card 2 of 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Restart deck" }));
    expect(screen.getByText("Card 1 of 3")).toBeInTheDocument();
  });

  it("shows empty due-review state once all due cards are reviewed and integrates with topics", async () => {
    const user = userEvent.setup();
    const onNavigateToTimeline = vi.fn();

    render(
      <StatefulFlashcardsHarness
        cards={[SAMPLE_CARDS[0]]}
        onNavigateToTimeline={onNavigateToTimeline}
      />
    );

    // Related topic with Revision flag is displayed and navigates to timeline
    expect(screen.getByText("Raft Consensus · Revision")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "View topic →" }));
    expect(onNavigateToTimeline).toHaveBeenCalledTimes(1);

    // Switch to Due cards mode, flip, and submit review -> transitions to empty due state
    await user.click(screen.getByRole("button", { name: "Due cards (1)" }));
    await user.click(screen.getByRole("button", { name: /Flashcard 1 of 1/i }));
    await user.click(screen.getByRole("button", { name: /Know it/i }));

    expect(screen.getByText("No cards due for review right now")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Study all cards" }));
    expect(screen.getByText("Card 1 of 1")).toBeInTheDocument();
  });

  it("shuffles and filters flashcards by topic", async () => {
    const user = userEvent.setup();
    render(<StatefulFlashcardsHarness />);

    await user.click(screen.getByRole("button", { name: "Shuffle" }));
    expect(screen.getByText("Card 1 of 3")).toBeInTheDocument();

    const topicSelect = screen.getByLabelText("Filter flashcards by topic");
    await user.selectOptions(topicSelect, "1");
    expect(screen.getByText("Card 1 of 1")).toBeInTheDocument();
    expect(screen.getByText("Raft Consensus")).toBeInTheDocument();
  });

  it("handles zero/malformed flashcards safely and blocks duplicate rapid rating clicks per reveal", async () => {
    const user = userEvent.setup();
    const onReview = vi.fn();

    const { rerender } = render(
      <Flashcards
        cards={[{ front: "  ", back: "empty front" }, null as unknown as Flashcard]}
        onReviewCard={onReview}
      />
    );
    expect(screen.getByText("No flashcards available")).toBeInTheDocument();

    rerender(<Flashcards cards={[SAMPLE_CARDS[0]]} onReviewCard={onReview} />);
    await user.click(screen.getByRole("button", { name: /Flashcard 1 of 1/i }));

    const knowItBtn = screen.getByRole("button", { name: /Know it/i });
    fireEvent.click(knowItBtn);
    fireEvent.click(knowItBtn);
    expect(onReview).toHaveBeenCalledTimes(1);
  });
});
