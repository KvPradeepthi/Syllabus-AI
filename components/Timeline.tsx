"use client";

import { useMemo, useState } from "react";
import { TopicNotesEditor } from "@/components/TopicNotesEditor";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  ProgressBar,
  Select,
} from "@/components/ui";
import { formatMinutes, getPeriodProgress } from "@/lib/dashboard-metrics";
import {
  createDefaultProgress,
  getTopicNoteKey,
  type StudyPlanProgress,
  type StudyTab,
  type TopicFlag,
  type TopicStatus,
} from "@/lib/storage";
import { findRelatedStudyItems } from "@/lib/topic-matching";
import { getTopicBookmarkRef, type BookmarkTargetType } from "@/lib/workspace";
import type { Flashcard, QuizQuestion, TimelineItem } from "@/lib/types";

type TopicFilter = "all" | "pending" | "completed" | "revision";
type TopicSort = "order" | "pending_first" | "revision_first";

export type TimelineProps = {
  items: TimelineItem[];
  progress?: StudyPlanProgress;
  flashcards?: Flashcard[];
  quiz?: QuizQuestion[];
  focusedTopicOrder?: number | null;
  onSetTopicStatus?: (order: number, status: TopicStatus) => void;
  onToggleTopicFlag?: (order: number, flag: TopicFlag) => void;
  onSetTopicNote?: (order: number, note: string) => void;
  onSaveTopicNote?: (input: {
    id?: string;
    topicOrder: number;
    title: string;
    content: string;
  }) => void;
  onDeleteTopicNote?: (noteId: string) => void;
  onToggleBookmark?: (input: {
    targetType: BookmarkTargetType;
    targetRef: string;
    title: string;
    subtitle?: string;
    topicOrder?: number;
  }) => void;
  onNavigateTab?: (tab: StudyTab) => void;
};

export default function Timeline({
  items,
  progress,
  flashcards = [],
  quiz = [],
  focusedTopicOrder = null,
  onSetTopicStatus,
  onToggleTopicFlag,
  onSetTopicNote,
  onSaveTopicNote,
  onDeleteTopicNote,
  onToggleBookmark,
  onNavigateTab,
}: TimelineProps) {
  const [filter, setFilter] = useState<TopicFilter>("all");
  const [sortBy, setSortBy] = useState<TopicSort>("order");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedOrders, setExpandedOrders] = useState<Set<number>>(
    () => new Set(focusedTopicOrder !== null ? [focusedTopicOrder] : [])
  );

  const safeProgress = progress ?? createDefaultProgress();
  const bookmarkedTopicRefs = useMemo(
    () =>
      new Set(
        safeProgress.bookmarkItems
          .filter((b) => b.targetType === "topic")
          .map((b) => b.targetRef)
      ),
    [safeProgress.bookmarkItems]
  );

  const completedSet = useMemo(
    () => new Set(safeProgress.completedTopicOrders),
    [safeProgress.completedTopicOrders]
  );
  const inProgressSet = useMemo(
    () => new Set(safeProgress.inProgressTopicOrders),
    [safeProgress.inProgressTopicOrders]
  );
  const difficultSet = useMemo(
    () => new Set(safeProgress.difficultTopicOrders),
    [safeProgress.difficultTopicOrders]
  );
  const revisionSet = useMemo(
    () => new Set(safeProgress.revisionTopicOrders),
    [safeProgress.revisionTopicOrders]
  );

  const safeItems = useMemo(() => (Array.isArray(items) ? items : []), [items]);

  const stats = useMemo(() => {
    let completedCount = 0;
    let totalMinutes = 0;
    let completedMinutes = 0;
    let revisionCount = 0;

    for (const item of safeItems) {
      const mins =
        typeof item.estimatedMinutes === "number" && item.estimatedMinutes > 0
          ? item.estimatedMinutes
          : 0;
      totalMinutes += mins;
      if (completedSet.has(item.order)) {
        completedCount += 1;
        completedMinutes += mins;
      }
      if (revisionSet.has(item.order)) {
        revisionCount += 1;
      }
    }

    const totalCount = safeItems.length;
    const pendingCount = Math.max(0, totalCount - completedCount);
    const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      totalCount,
      completedCount,
      pendingCount,
      revisionCount,
      totalMinutes,
      completedMinutes,
      percent,
    };
  }, [completedSet, revisionSet, safeItems]);

  const periodProgress = useMemo(
    () => getPeriodProgress(safeItems, safeProgress.completedTopicOrders),
    [safeItems, safeProgress.completedTopicOrders]
  );

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = safeItems.filter((item) => {
      const isCompleted = completedSet.has(item.order);
      const isRevision = revisionSet.has(item.order);

      if (filter === "pending" && isCompleted) return false;
      if (filter === "completed" && !isCompleted) return false;
      if (filter === "revision" && !isRevision) return false;

      if (query) {
        const haystack = [item.topic, item.summary, ...(item.subtopics ?? [])]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    return filtered.slice().sort((a, b) => {
      if (sortBy === "pending_first") {
        const aDone = completedSet.has(a.order) ? 1 : 0;
        const bDone = completedSet.has(b.order) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
      } else if (sortBy === "revision_first") {
        const aRev = revisionSet.has(a.order) ? 0 : 1;
        const bRev = revisionSet.has(b.order) ? 0 : 1;
        if (aRev !== bRev) return aRev - bRev;
      }
      return a.order - b.order;
    });
  }, [completedSet, filter, revisionSet, safeItems, searchQuery, sortBy]);

  function toggleExpanded(order: number) {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(order)) {
        next.delete(order);
      } else {
        next.add(order);
      }
      return next;
    });
  }

  function resetFilters() {
    setFilter("all");
    setSortBy("order");
    setSearchQuery("");
  }

  if (safeItems.length === 0) {
    return (
      <EmptyState
        title="No timeline items available"
        description="This study suite does not contain any timeline topics."
      />
    );
  }

  const filterButtons: Array<{ id: TopicFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: stats.totalCount },
    { id: "pending", label: "Pending", count: stats.pendingCount },
    { id: "completed", label: "Completed", count: stats.completedCount },
    { id: "revision", label: "Revision", count: stats.revisionCount },
  ];

  return (
    <div className="space-y-6">
      {/* Progress Visualization Summary */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-paper">Study timeline</h2>
            <p className="text-xs text-paper-dim mt-0.5">
              Track completion, flag topics for revision, and keep notes per topic.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={stats.percent === 100 ? "success" : "accent"} size="md">
              {stats.percent}% complete
            </Badge>
            {stats.totalMinutes > 0 && (
              <Badge variant="outline" size="md">
                {formatMinutes(stats.completedMinutes)} / {formatMinutes(stats.totalMinutes)} studied
              </Badge>
            )}
          </div>
        </div>

        <ProgressBar
          label={`${stats.completedCount} of ${stats.totalCount} topics completed · ${stats.pendingCount} remaining`}
          value={stats.completedCount}
          max={Math.max(1, stats.totalCount)}
          variant={stats.percent === 100 ? "success" : "accent"}
          size="md"
        />

        {periodProgress.length > 0 && (
          <div className="pt-2 border-t border-ink-line/60">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim mb-2.5">
              Progress by section
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {periodProgress.map((period) => (
                <div
                  key={period.label}
                  className="rounded-[var(--radius-md)] bg-ink border border-ink-line/80 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="text-paper">{period.label}</span>
                    <span className="text-paper-dim">
                      {period.completedTopics}/{period.totalTopics}
                    </span>
                  </div>
                  <ProgressBar
                    value={period.completedTopics}
                    max={Math.max(1, period.totalTopics)}
                    variant={period.percent === 100 ? "success" : "accent"}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Study Plan Controls */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              aria-label="Search topics"
              placeholder="Search topics or descriptions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              rightAdornment={
                searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="font-mono text-xs text-paper-dim hover:text-paper cursor-pointer rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter"
                  >
                    Clear
                  </button>
                ) : undefined
              }
            />
          </div>
          <div className="sm:w-56">
            <Select
              aria-label="Sort topics"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TopicSort)}
              options={[
                { value: "order", label: "Original study order" },
                { value: "pending_first", label: "Pending first" },
                { value: "revision_first", label: "Needs revision first" },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter topics">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(btn.id)}
                className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1.5 rounded-[var(--radius-pill)] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
                  active
                    ? "bg-highlighter text-ink border-highlighter font-medium"
                    : "border-ink-line text-paper-dim hover:border-paper-dim hover:text-paper"
                }`}
              >
                {btn.label} ({btn.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Topic List */}
      {visibleItems.length === 0 ? (
        <EmptyState
          title="No matching topics"
          description="No topics match the current search query or filter."
          action={
            <Button variant="secondary" size="sm" onClick={resetFilters}>
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="relative pl-8">
          <div className="absolute left-[11px] top-3 bottom-3 w-px bg-ink-line" aria-hidden="true" />
          <ul className="space-y-4">
            {visibleItems.map((item, idx) => {
              const isCompleted = completedSet.has(item.order);
              const isInProgress = !isCompleted && inProgressSet.has(item.order);
              const isDifficult = difficultSet.has(item.order);
              const isRevision = revisionSet.has(item.order);
              const isExpanded = expandedOrders.has(item.order);
              const topicRef = getTopicBookmarkRef(item.order);
              const isBookmarked = bookmarkedTopicRefs.has(topicRef);
              const noteValue = safeProgress.notes[getTopicNoteKey(item.order)] ?? "";
              const structuredNotesForTopic = safeProgress.topicNotes.filter(
                (n) => n.topicOrder === item.order
              );
              const detailId = `topic-detail-${item.order}-${idx}`;

              const status: TopicStatus = isCompleted
                ? "completed"
                : isInProgress
                  ? "in_progress"
                  : "pending";

              const related = isExpanded
                ? findRelatedStudyItems(item, flashcards, quiz)
                : { flashcards: [], quizQuestions: [] };

              return (
                <li key={`${item.order}-${idx}`} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-8 top-4 h-6 w-6 rounded-full border flex items-center justify-center font-mono text-[11px] transition-colors ${
                      isCompleted
                        ? "bg-teal text-ink border-teal font-semibold"
                        : isInProgress
                          ? "bg-highlighter text-ink border-highlighter font-semibold"
                          : isRevision
                            ? "bg-ink-raised border-coral text-coral"
                            : "bg-ink-raised border-ink-line text-paper-dim"
                    }`}
                  >
                    {isCompleted ? "✓" : item.order}
                  </span>

                  <Card
                    padding="md"
                    className={`transition-colors duration-150 ${
                      isCompleted
                        ? "border-teal/40 bg-teal/5"
                        : isInProgress
                          ? "border-highlighter/60 bg-highlighter/5"
                          : isRevision
                            ? "border-coral/50"
                            : ""
                    }`}
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3
                              className={`font-display text-base font-medium leading-snug ${
                                isCompleted ? "text-paper/85" : "text-paper"
                              }`}
                            >
                              {item.topic}
                            </h3>
                            {isCompleted && (
                              <Badge variant="success" size="sm">
                                Completed
                              </Badge>
                            )}
                            {isInProgress && (
                              <Badge variant="accent" size="sm" dot>
                                In progress
                              </Badge>
                            )}
                            {isRevision && (
                              <Badge variant="danger" size="sm">
                                Revision
                              </Badge>
                            )}
                            {isDifficult && (
                              <Badge variant="outline" size="sm">
                                Difficult
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-paper-dim leading-relaxed">{item.summary}</p>
                        </div>

                        <span className="font-mono text-xs text-highlighter whitespace-nowrap shrink-0 self-start">
                          {item.estimatedMinutes}m
                        </span>
                      </div>

                      {/* Primary per-topic actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ink-line/50">
                        <div className="flex flex-wrap items-center gap-2">
                          {isCompleted ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onSetTopicStatus?.(item.order, "pending")}
                            >
                              Undo completion
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => onSetTopicStatus?.(item.order, "completed")}
                            >
                              Mark completed
                            </Button>
                          )}

                          {!isCompleted && (
                            <Button
                              variant={isInProgress ? "secondary" : "ghost"}
                              size="sm"
                              aria-pressed={isInProgress}
                              onClick={() =>
                                onSetTopicStatus?.(
                                  item.order,
                                  isInProgress ? "pending" : "in_progress"
                                )
                              }
                            >
                              {isInProgress ? "Pause progress" : "Mark in progress"}
                            </Button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {onToggleBookmark && (
                            <Button
                              variant={isBookmarked ? "secondary" : "ghost"}
                              size="sm"
                              aria-pressed={isBookmarked}
                              onClick={() =>
                                onToggleBookmark({
                                  targetType: "topic",
                                  targetRef: topicRef,
                                  title: item.topic,
                                  subtitle: item.summary,
                                  topicOrder: item.order,
                                })
                              }
                            >
                              {isBookmarked ? "Bookmarked ★" : "Bookmark"}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-expanded={isExpanded}
                            aria-controls={detailId}
                            onClick={() => toggleExpanded(item.order)}
                          >
                            {isExpanded ? "Hide details" : "Details"}
                          </Button>
                        </div>
                      </div>

                      {/* Expandable Topic Detail View */}
                      {isExpanded && (
                        <div
                          id={detailId}
                          className="mt-1 pt-4 border-t border-ink-line/70 space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-paper-dim">
                            <span>
                              Status:{" "}
                              <strong className="text-paper uppercase">
                                {status.replace("_", " ")}
                              </strong>{" "}
                              · Est. duration: {item.estimatedMinutes} minutes
                            </span>
                            {noteValue.trim() && (
                              <Badge variant="default" size="sm">
                                Has notes
                              </Badge>
                            )}
                          </div>

                          {item.subtopics && item.subtopics.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                                Subtopics
                              </p>
                              <ul className="list-disc list-inside space-y-1 text-sm text-paper-dim">
                                {item.subtopics.map((subtopic, sIdx) => (
                                  <li key={sIdx} className="text-paper/90">
                                    {subtopic}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Study Flags & Revisit */}
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant={isRevision ? "danger" : "outline"}
                              size="sm"
                              aria-pressed={isRevision}
                              onClick={() => onToggleTopicFlag?.(item.order, "revision")}
                            >
                              {isRevision ? "Flagged for revision" : "Flag for revision"}
                            </Button>
                            <Button
                              variant={isDifficult ? "secondary" : "outline"}
                              size="sm"
                              aria-pressed={isDifficult}
                              onClick={() => onToggleTopicFlag?.(item.order, "difficult")}
                            >
                              {isDifficult ? "Marked difficult" : "Mark as difficult"}
                            </Button>
                            {isCompleted && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onSetTopicStatus?.(item.order, "in_progress")}
                              >
                                Revisit topic
                              </Button>
                            )}
                          </div>

                          {/* Related Flashcards */}
                          {related.flashcards.length > 0 && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                                  Related flashcards ({related.flashcards.length})
                                </p>
                                {onNavigateTab && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onNavigateTab("flashcards")}
                                  >
                                    Study flashcards →
                                  </Button>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {related.flashcards.map(({ index, card }) => (
                                  <div
                                    key={index}
                                    className="rounded-[var(--radius-md)] bg-ink border border-ink-line p-3 text-xs space-y-1"
                                  >
                                    <p className="font-medium text-paper">{card.front}</p>
                                    <p className="text-paper-dim">{card.back}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Related Quiz Questions */}
                          {related.quizQuestions.length > 0 && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                                  Related quiz questions ({related.quizQuestions.length})
                                </p>
                                {onNavigateTab && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onNavigateTab("quiz")}
                                  >
                                    Open quiz →
                                  </Button>
                                )}
                              </div>
                              <ul className="space-y-1.5">
                                {related.quizQuestions.map(({ index, question }) => (
                                  <li
                                    key={index}
                                    className="rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2 text-xs text-paper"
                                  >
                                    <span className="font-mono text-highlighter mr-1.5">
                                      Q{index + 1}.
                                    </span>
                                    {question.question}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Topic Notes */}
                          <TopicNotesEditor
                            topicOrder={item.order}
                            topicTitle={item.topic}
                            legacyNoteValue={noteValue}
                            structuredNotes={structuredNotesForTopic}
                            onLegacyNoteChange={onSetTopicNote}
                            onSaveNote={onSaveTopicNote}
                            onDeleteNote={onDeleteTopicNote}
                          />
                        </div>
                      )}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
