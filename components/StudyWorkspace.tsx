"use client";

import Timeline from "@/components/Timeline";
import Flashcards from "@/components/Flashcards";
import Quiz from "@/components/Quiz";
import {
  Badge,
  Button,
  ProgressBar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { formatMinutes, getPlanProgressSummary } from "@/lib/dashboard-metrics";
import { getGeminiModelLabel } from "@/lib/gemini-config";
import type { QuizAttemptRecord } from "@/lib/quiz-engine";
import type { FlashcardResponse } from "@/lib/spaced-repetition";
import type { StoredStudyPlan, StudyTab, TopicFlag, TopicStatus } from "@/lib/storage";
import type { BookmarkTargetType } from "@/lib/workspace";

export type StudyWorkspaceProps = {
  plan: StoredStudyPlan;
  activeTab: StudyTab;
  onTabChange: (tab: StudyTab) => void;
  onBackToDashboard: () => void;
  onNewUpload: () => void;
  onOpenWorkspace?: () => void;
  focusedTopicOrder?: number | null;
  focusedCardIndex?: number | null;
  focusedQuestionIndex?: number | null;
  focusNonce?: number;
  onQuizAttemptSubmit: (attempt: QuizAttemptRecord) => void;
  onSetTopicStatus: (order: number, status: TopicStatus) => void;
  onToggleTopicFlag: (order: number, flag: TopicFlag) => void;
  onSetTopicNote: (order: number, note: string) => void;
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
    fallbackIndex?: number;
  }) => void;
  onReviewFlashcard: (cardIndex: number, response: FlashcardResponse) => void;
};

export default function StudyWorkspace({
  plan,
  activeTab,
  onTabChange,
  onBackToDashboard,
  onNewUpload,
  onOpenWorkspace,
  focusedTopicOrder = null,
  focusedCardIndex = null,
  focusedQuestionIndex = null,
  focusNonce = 0,
  onQuizAttemptSubmit,
  onSetTopicStatus,
  onToggleTopicFlag,
  onSetTopicNote,
  onSaveTopicNote,
  onDeleteTopicNote,
  onToggleBookmark,
  onReviewFlashcard,
}: StudyWorkspaceProps) {
  const { suite, progress } = plan;
  const summary = getPlanProgressSummary(plan);
  const modelLabel = getGeminiModelLabel(suite.modelUsed);

  return (
    <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 flex-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <p className="font-mono text-xs tracking-widest text-highlighter uppercase">
              SyllabusAI
            </p>
            {modelLabel && <Badge variant="outline">{modelLabel}</Badge>}
          </div>
          <h1 className="font-display text-2xl font-semibold text-paper">{suite.subject}</h1>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 self-start sm:self-auto shrink-0">
          <Button variant="outline" size="sm" onClick={onBackToDashboard} className="whitespace-nowrap">
            Dashboard
          </Button>
          {onOpenWorkspace && (
            <Button variant="outline" size="sm" onClick={onOpenWorkspace} className="whitespace-nowrap">
              Saved workspace
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onNewUpload} className="whitespace-nowrap">
            New upload
          </Button>
        </div>
      </div>

      <div className="mb-6 bg-ink-raised border border-ink-line rounded-[var(--radius-lg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-xs uppercase tracking-wider text-paper-dim">
            Topic Progress
          </span>
          <span className="font-mono text-xs text-highlighter font-semibold">
            {summary.completedTopics}/{summary.totalTopics} topics completed
          </span>
          {summary.totalMinutes > 0 && (
            <span className="font-mono text-xs text-paper-dim">
              ({formatMinutes(summary.completedMinutes)} / {formatMinutes(summary.totalMinutes)})
            </span>
          )}
        </div>
        <div className="w-full sm:w-48">
          <ProgressBar
            value={summary.completedTopics}
            max={Math.max(1, summary.totalTopics)}
            variant={summary.progressPercent === 100 && summary.totalTopics > 0 ? "success" : "accent"}
          />
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          if (next === "timeline" || next === "flashcards" || next === "quiz") {
            onTabChange(next);
          }
        }}
      >
        <TabsList aria-label="Study sections" className="mb-8">
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="flashcards">Flashcards</TabsTrigger>
          <TabsTrigger value="quiz">Quiz</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline" keepMounted>
          <Timeline
            key={`${plan.id}-t-${focusedTopicOrder !== null ? focusNonce : 0}`}
            items={suite.timeline}
            progress={progress}
            flashcards={suite.flashcards}
            quiz={suite.quiz}
            focusedTopicOrder={focusedTopicOrder}
            onSetTopicStatus={onSetTopicStatus}
            onToggleTopicFlag={onToggleTopicFlag}
            onSetTopicNote={onSetTopicNote}
            onSaveTopicNote={onSaveTopicNote}
            onDeleteTopicNote={onDeleteTopicNote}
            onToggleBookmark={onToggleBookmark}
            onNavigateTab={onTabChange}
          />
        </TabsContent>
        <TabsContent value="flashcards" keepMounted>
          <Flashcards
            key={`${plan.id}-f-${focusedCardIndex !== null ? focusNonce : 0}`}
            cards={suite.flashcards}
            reviews={progress.flashcardReviews}
            timeline={suite.timeline}
            revisionTopicOrders={progress.revisionTopicOrders}
            bookmarkedRefs={progress.bookmarks}
            initialCardIndex={focusedCardIndex}
            isActive={activeTab === "flashcards"}
            onReviewCard={onReviewFlashcard}
            onToggleBookmark={onToggleBookmark}
            onNavigateToTimeline={() => onTabChange("timeline")}
          />
        </TabsContent>
        <TabsContent value="quiz" keepMounted>
          <Quiz
            key={`${plan.id}-q-${focusedQuestionIndex !== null ? focusNonce : 0}`}
            questions={suite.quiz}
            history={progress.quizHistory}
            timeline={suite.timeline}
            bookmarkedRefs={progress.bookmarks}
            initialQuestionIndex={focusedQuestionIndex}
            isActive={activeTab === "quiz"}
            onSubmitAttempt={onQuizAttemptSubmit}
            onToggleBookmark={onToggleBookmark}
            onNavigateToTimeline={() => onTabChange("timeline")}
            onNavigateToFlashcards={() => onTabChange("flashcards")}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
