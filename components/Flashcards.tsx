"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, EmptyState, Select } from "@/components/ui";
import {
  findReliableTopicForCard,
  getFlashcardIndicesForTopic,
} from "@/lib/flashcard-topics";
import {
  calculateNextReview,
  computeFlashcardMetrics,
  filterCardIndicesByMode,
  formatReviewInterval,
  getEarliestNextReviewDate,
  shuffleIndices,
  type FlashcardResponse,
  type FlashcardReviewRecord,
  type FlashcardRevisionMode,
} from "@/lib/spaced-repetition";
import { getFlashcardBookmarkRef } from "@/lib/workspace";
import type { Flashcard, TimelineItem } from "@/lib/types";

export type FlashcardsProps = {
  cards: Flashcard[];
  reviews?: Record<string, FlashcardReviewRecord>;
  timeline?: TimelineItem[];
  revisionTopicOrders?: number[];
  bookmarkedRefs?: readonly string[];
  initialCardIndex?: number | null;
  isActive?: boolean;
  onReviewCard?: (cardIndex: number, response: FlashcardResponse) => void;
  onToggleBookmark?: (input: {
    targetType: "flashcard";
    targetRef: string;
    title: string;
    subtitle?: string;
    fallbackIndex?: number;
  }) => void;
  onNavigateToTimeline?: () => void;
};

const MODE_LABELS: Array<{ id: FlashcardRevisionMode; label: string }> = [
  { id: "all", label: "All cards" },
  { id: "due", label: "Due cards" },
  { id: "learning", label: "Learning" },
  { id: "mastered", label: "Mastered" },
];

function isEditableOrInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  if (target.closest('button, a, [role="tab"], [role="menuitem"]')) return true;
  return false;
}

export default function Flashcards({
  cards,
  reviews = {},
  timeline = [],
  revisionTopicOrders = [],
  bookmarkedRefs = [],
  initialCardIndex = null,
  isActive = true,
  onReviewCard,
  onToggleBookmark,
  onNavigateToTimeline,
}: FlashcardsProps) {
  const [mode, setMode] = useState<FlashcardRevisionMode>("all");
  const [selectedTopicOrder, setSelectedTopicOrder] = useState<string>("all");
  const [shuffledOrder, setShuffledOrder] = useState<number[] | null>(null);
  const [cursor, setCursor] = useState(() =>
    initialCardIndex !== null && initialCardIndex >= 0 ? initialCardIndex : 0
  );
  const [flipped, setFlipped] = useState(false);
  const [revealedInVisit, setRevealedInVisit] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const safeCards = useMemo(
    () =>
      Array.isArray(cards)
        ? cards.filter(
            (card) =>
              Boolean(card) &&
              typeof card.front === "string" &&
              card.front.trim().length > 0 &&
              typeof card.back === "string" &&
              card.back.trim().length > 0
          )
        : [],
    [cards]
  );

  const metrics = useMemo(
    () => computeFlashcardMetrics(safeCards.length, reviews),
    [safeCards.length, reviews]
  );

  const topicOptions = useMemo(() => {
    const revisionSet = new Set(revisionTopicOrders);
    const opts: Array<{ value: string; label: string }> = [
      { value: "all", label: "All topics" },
    ];
    for (const topic of timeline) {
      const matched = getFlashcardIndicesForTopic(topic, safeCards);
      if (matched.length > 0) {
        const revSuffix = revisionSet.has(topic.order) ? " [Revision]" : "";
        opts.push({
          value: String(topic.order),
          label: `${topic.topic} (${matched.length})${revSuffix}`,
        });
      }
    }
    return opts;
  }, [revisionTopicOrders, safeCards, timeline]);

  const topicAllowedSet = useMemo(() => {
    if (selectedTopicOrder === "all") return null;
    const orderNum = Number(selectedTopicOrder);
    const topic = timeline.find((t) => t.order === orderNum);
    if (!topic) return null;
    return new Set(getFlashcardIndicesForTopic(topic, safeCards));
  }, [safeCards, selectedTopicOrder, timeline]);

  const baseIndices = useMemo(() => {
    const modeIndices = filterCardIndicesByMode(safeCards.length, reviews, mode);
    if (!topicAllowedSet) return modeIndices;
    return modeIndices.filter((idx) => topicAllowedSet.has(idx));
  }, [mode, reviews, safeCards.length, topicAllowedSet]);

  const deckIndices = useMemo(() => {
    if (!shuffledOrder) return baseIndices;
    const allowed = new Set(baseIndices);
    const ordered = shuffledOrder.filter((idx) => allowed.has(idx));
    for (const idx of baseIndices) {
      if (!ordered.includes(idx)) ordered.push(idx);
    }
    return ordered;
  }, [baseIndices, shuffledOrder]);

  const safeCursor = deckIndices.length > 0 ? Math.min(cursor, deckIndices.length - 1) : 0;
  const activeCardIndex = deckIndices[safeCursor] ?? null;
  const activeCard = activeCardIndex !== null ? safeCards[activeCardIndex] : null;
  const activeReview = activeCardIndex !== null ? reviews[String(activeCardIndex)] : undefined;
  const activeCardRef = activeCard ? getFlashcardBookmarkRef(activeCard) : null;
  const isCardBookmarked = activeCardRef ? bookmarkedRefs.includes(activeCardRef) : false;

  const relatedTopic = useMemo(() => {
    if (activeCardIndex === null) return null;
    return findReliableTopicForCard(
      activeCardIndex,
      timeline,
      safeCards,
      revisionTopicOrders
    );
  }, [activeCardIndex, revisionTopicOrders, safeCards, timeline]);

  const toggleFlip = useCallback(() => {
    reviewLockRef.current = false;
    setFlipped((prev) => !prev);
    setRevealedInVisit(true);
  }, []);

  const navigateRelative = useCallback(
    (delta: number) => {
      if (deckIndices.length === 0) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      reviewLockRef.current = false;
      setFlipped(false);
      setRevealedInVisit(false);
      timerRef.current = setTimeout(() => {
        setCursor((prev) => {
          const base = Math.min(prev, deckIndices.length - 1);
          return (base + delta + deckIndices.length) % deckIndices.length;
        });
        timerRef.current = null;
      }, 120);
    },
    [deckIndices.length]
  );

  const handleRestartDeck = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    reviewLockRef.current = false;
    setFlipped(false);
    setRevealedInVisit(false);
    setCursor(0);
  }, []);

  const handleShuffle = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    reviewLockRef.current = false;
    setFlipped(false);
    setRevealedInVisit(false);
    setCursor(0);
    setShuffledOrder(shuffleIndices(baseIndices));
  }, [baseIndices]);

  const handleReview = useCallback(
    (response: FlashcardResponse) => {
      if (activeCardIndex === null || !revealedInVisit || reviewLockRef.current) return;
      reviewLockRef.current = true;

      const predicted = calculateNextReview(activeReview, response);
      const willLeaveDeck =
        mode === "due" ||
        (mode === "learning" && predicted.masteryStatus === "mastered") ||
        (mode === "mastered" && predicted.masteryStatus !== "mastered");

      if (timerRef.current) clearTimeout(timerRef.current);
      setFlipped(false);
      setRevealedInVisit(false);

      onReviewCard?.(activeCardIndex, response);

      if (willLeaveDeck) {
        const remainingCount = Math.max(0, deckIndices.length - 1);
        setCursor((prev) => (remainingCount === 0 ? 0 : prev >= remainingCount ? 0 : prev));
      } else if (deckIndices.length > 0) {
        setCursor((prev) => (Math.min(prev, deckIndices.length - 1) + 1) % deckIndices.length);
      }
    },
    [activeCardIndex, activeReview, deckIndices.length, mode, onReviewCard, revealedInVisit]
  );

  useEffect(() => {
    if (!isActive || deckIndices.length === 0) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target !== cardRef.current && isEditableOrInteractiveTarget(e.target)) return;

      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        toggleFlip();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        navigateRelative(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        navigateRelative(1);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deckIndices.length, isActive, navigateRelative, toggleFlip]);

  if (safeCards.length === 0) {
    return (
      <EmptyState
        title="No flashcards available"
        description="This study suite does not contain any flashcards."
      />
    );
  }

  const modeCounts: Record<FlashcardRevisionMode, number> = {
    all: metrics.total,
    due: metrics.due,
    learning: metrics.learning,
    mastered: metrics.mastered,
  };

  const knowItPreview = formatReviewInterval(
    calculateNextReview(activeReview, "know_it").intervalMinutes
  );
  const almostPreview = formatReviewInterval(
    calculateNextReview(activeReview, "almost").intervalMinutes
  );
  const retryPreview = formatReviewInterval(
    calculateNextReview(activeReview, "didnt_know").intervalMinutes
  );

  const earliestNext = getEarliestNextReviewDate(safeCards.length, reviews);

  return (
    <div className="space-y-6">
      {/* Header & Metrics */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-paper">Flashcards</h2>
            <p className="text-xs text-paper-dim mt-0.5">
              Spaced revision deck · Space to flip, Left/Right arrows to navigate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleShuffle} disabled={deckIndices.length < 2}>
              Shuffle
            </Button>
            <Button variant="ghost" size="sm" onClick={handleRestartDeck} disabled={deckIndices.length === 0}>
              Restart deck
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Total</p>
            <p className="font-display text-lg font-semibold text-paper">{metrics.total}</p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Due now</p>
            <p className="font-display text-lg font-semibold text-highlighter">{metrics.due}</p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Learning</p>
            <p className="font-display text-lg font-semibold text-paper">{metrics.learning}</p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Mastered</p>
            <p className="font-display text-lg font-semibold text-teal">{metrics.mastered}</p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">
              Reviewed today
            </p>
            <p className="font-display text-lg font-semibold text-paper">{metrics.reviewedToday}</p>
          </div>
        </div>
      </Card>

      {/* Revision Modes & Topic Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Revision mode">
          {MODE_LABELS.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setMode(item.id);
                  setCursor(0);
                  setFlipped(false);
                  setRevealedInVisit(false);
                }}
                className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1.5 rounded-[var(--radius-pill)] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
                  active
                    ? "bg-highlighter text-ink border-highlighter font-medium"
                    : "border-ink-line text-paper-dim hover:border-paper-dim hover:text-paper"
                }`}
              >
                {item.label} ({modeCounts[item.id]})
              </button>
            );
          })}
        </div>

        {topicOptions.length > 1 && (
          <div className="md:w-64">
            <Select
              aria-label="Filter flashcards by topic"
              value={selectedTopicOrder}
              onChange={(e) => {
                setSelectedTopicOrder(e.target.value);
                setCursor(0);
                setFlipped(false);
                setRevealedInVisit(false);
              }}
              options={topicOptions}
            />
          </div>
        )}
      </div>

      {/* Empty Mode State or Active Card */}
      {!activeCard || activeCardIndex === null ? (
        <EmptyState
          title={
            mode === "due"
              ? "No cards due for review right now"
              : mode === "learning"
                ? "No cards currently in learning"
                : mode === "mastered"
                  ? "No mastered cards yet"
                  : "No matching flashcards"
          }
          description={
            mode === "due"
              ? earliestNext
                ? `All scheduled reviews are complete. Next card is due ${earliestNext.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`
                : "All cards in this deck have been reviewed."
              : "Switch back to All cards or adjust your topic filter to keep studying."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {mode !== "all" && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setMode("all");
                    setCursor(0);
                    setFlipped(false);
                    setRevealedInVisit(false);
                  }}
                >
                  Study all cards
                </Button>
              )}
              {selectedTopicOrder !== "all" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedTopicOrder("all");
                    setCursor(0);
                  }}
                >
                  Clear topic filter
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Card Status & Related Topic Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 max-w-xl mx-auto">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-paper-dim">
                Card {safeCursor + 1} of {deckIndices.length}
              </span>
              <Badge
                variant={
                  activeReview?.masteryStatus === "mastered"
                    ? "success"
                    : activeReview?.masteryStatus === "learning"
                      ? "accent"
                      : "default"
                }
              >
                {activeReview?.masteryStatus === "mastered"
                  ? "Mastered"
                  : activeReview?.masteryStatus === "learning"
                    ? "Learning"
                    : "New"}
              </Badge>
              {activeReview && activeReview.reviewCount > 0 && (
                <span className="font-mono text-[11px] text-paper-dim">
                  {activeReview.reviewCount} review{activeReview.reviewCount === 1 ? "" : "s"} ·{" "}
                  interval {formatReviewInterval(activeReview.intervalMinutes)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onToggleBookmark && activeCardRef && (
                <Button
                  variant={isCardBookmarked ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={isCardBookmarked}
                  onClick={() =>
                    onToggleBookmark({
                      targetType: "flashcard",
                      targetRef: activeCardRef,
                      title: activeCard.front,
                      subtitle: activeCard.back,
                      fallbackIndex: activeCardIndex,
                    })
                  }
                >
                  {isCardBookmarked ? "Bookmarked ★" : "Bookmark"}
                </Button>
              )}
              {relatedTopic && (
                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <Badge variant={relatedTopic.isRevision ? "danger" : "outline"} size="sm" wrap>
                    {relatedTopic.topic.topic}
                    {relatedTopic.isRevision ? " · Revision" : ""}
                  </Badge>
                  {onNavigateToTimeline && (
                    <Button variant="ghost" size="sm" onClick={onNavigateToTimeline}>
                      View topic →
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 3D Flip Card */}
          <div
            ref={cardRef}
            role="button"
            tabIndex={0}
            aria-pressed={flipped}
            aria-label={`Flashcard ${safeCursor + 1} of ${deckIndices.length}. ${
              flipped ? "Showing answer" : "Showing question"
            }. Press Space or Enter to flip.`}
            className={`card-flip relative w-full min-h-64 sm:min-h-72 mx-auto max-w-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter rounded-[var(--radius-xl)] ${
              flipped ? "card-flipped" : ""
            }`}
            style={{ perspective: "1000px" }}
            onClick={toggleFlip}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                toggleFlip();
              }
            }}
          >
            <div
              className="card-flip-inner grid w-full min-h-64 sm:min-h-72"
              style={{ transformStyle: "preserve-3d" }}
            >
              <div
                aria-hidden={flipped}
                className="card-face [grid-area:1/1] rounded-[var(--radius-xl)] bg-ink-raised border border-ink-line p-6 sm:p-8 flex flex-col items-center justify-center text-center shadow-[var(--shadow-md)]"
              >
                <span className="font-mono text-[10px] uppercase tracking-widest text-highlighter mb-3">
                  Question
                </span>
                <p className="font-display text-lg sm:text-xl text-paper leading-snug">
                  {activeCard.front}
                </p>
                <span className="mt-6 text-xs text-paper-dim font-mono">
                  Click or press Space to reveal answer
                </span>
              </div>

              <div
                aria-hidden={!flipped}
                className="card-face card-back [grid-area:1/1] rounded-[var(--radius-xl)] bg-highlighter/10 border border-highlighter/40 p-6 sm:p-8 flex flex-col items-center justify-center text-center shadow-[var(--shadow-md)]"
              >
                <span className="font-mono text-[10px] uppercase tracking-widest text-highlighter mb-3">
                  Answer
                </span>
                <p className="font-display text-lg sm:text-xl text-paper leading-snug">
                  {activeCard.back}
                </p>
              </div>
            </div>
          </div>

          {/* Learning Feedback Buttons */}
          <div className="max-w-xl mx-auto space-y-2.5">
            <p className="text-center font-mono text-xs text-paper-dim">
              {revealedInVisit
                ? "How well did you recall this?"
                : "Reveal the answer first to record a spaced-repetition review."}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Button
                variant="danger"
                size="md"
                disabled={!revealedInVisit}
                onClick={() => handleReview("didnt_know")}
                fullWidth
              >
                Didn&apos;t know ({retryPreview})
              </Button>
              <Button
                variant="secondary"
                size="md"
                disabled={!revealedInVisit}
                onClick={() => handleReview("almost")}
                fullWidth
              >
                Almost ({almostPreview})
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={!revealedInVisit}
                onClick={() => handleReview("know_it")}
                fullWidth
              >
                Know it ({knowItPreview})
              </Button>
            </div>
          </div>

          {/* Prev / Flip / Next Navigation */}
          <div className="flex items-center justify-center gap-3 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateRelative(-1)}
              disabled={deckIndices.length < 2}
            >
              ← Prev
            </Button>
            <Button variant="ghost" size="sm" onClick={toggleFlip}>
              {flipped ? "Show question" : "Flip card"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateRelative(1)}
              disabled={deckIndices.length < 2}
            >
              Next →
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
