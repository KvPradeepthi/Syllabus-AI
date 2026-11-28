import { findRelatedStudyItems } from "@/lib/topic-matching";
import type { QuizQuestion, TimelineItem } from "@/lib/types";

export type QuizMode = "practice" | "exam";

export const MAX_QUIZ_HISTORY_PER_PLAN = 25;

export type QuizAttemptWeakTopic = {
  topicOrder: number;
  topicTitle: string;
  missedCount: number;
  totalCount: number;
};

export type QuizAttemptRecord = {
  id: string;
  completedAt: string;
  mode: QuizMode;
  questionIndices: number[];
  answers: (number | null)[];
  score: number;
  total: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracyPercent: number;
  durationSeconds: number | null;
  shuffled: boolean;
  weakTopics: QuizAttemptWeakTopic[];
};

export type QuizAnalytics = {
  totalAttempts: number;
  latestScore: number;
  latestTotal: number;
  latestAccuracy: number;
  bestScore: number;
  bestTotal: number;
  bestAccuracy: number;
  averageAccuracy: number;
  accuracyTrend: {
    deltaPercent: number;
    direction: "improving" | "declining" | "steady";
    recentAccuracies: number[];
  } | null;
  weakTopics: Array<{
    topicOrder: number;
    topicTitle: string;
    totalMissed: number;
    totalAsked: number;
  }>;
};

function createAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function findReliableTopicForQuestion(
  questionIndex: number,
  timeline: readonly TimelineItem[],
  quiz: readonly QuizQuestion[]
): TimelineItem | null {
  if (!timeline.length || questionIndex < 0 || questionIndex >= quiz.length) {
    return null;
  }

  let bestTopic: TimelineItem | null = null;
  let bestScore = 0;

  for (const topic of timeline) {
    const related = findRelatedStudyItems(topic, [], quiz);
    const rankIndex = related.quizQuestions.findIndex((entry) => entry.index === questionIndex);
    if (rankIndex === -1) continue;

    const score = related.quizQuestions.length - rankIndex;
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  return bestTopic;
}

export function getQuestionIndicesForTopic(
  topic: TimelineItem,
  quiz: readonly QuizQuestion[]
): number[] {
  const related = findRelatedStudyItems(topic, [], quiz);
  return related.quizQuestions.map((entry) => entry.index);
}

export function isValidOptionIndex(index: unknown, optionCount: number): index is number {
  return (
    typeof index === "number" &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < optionCount
  );
}

export function scoreQuizAttempt(params: {
  questions: readonly QuizQuestion[];
  questionIndices: readonly number[];
  answers: readonly (number | null | undefined)[];
  mode: QuizMode;
  timeline?: readonly TimelineItem[];
  durationSeconds?: number | null;
  shuffled?: boolean;
  completedAt?: string;
  id?: string;
}): QuizAttemptRecord {
  const {
    questions,
    questionIndices,
    answers,
    mode,
    timeline = [],
    durationSeconds = null,
    shuffled = false,
    completedAt = new Date().toISOString(),
    id = createAttemptId(),
  } = params;

  const validIndices: number[] = [];
  const normalizedAnswers: (number | null)[] = [];

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;

  const topicStats = new Map<
    number,
    { topicOrder: number; topicTitle: string; missedCount: number; totalCount: number }
  >();

  for (let pos = 0; pos < questionIndices.length; pos += 1) {
    const qIdx = questionIndices[pos];
    if (!Number.isInteger(qIdx) || qIdx < 0 || qIdx >= questions.length) {
      continue;
    }
    const q = questions[qIdx];
    const optionCount = Array.isArray(q.options) ? q.options.length : 0;
    const rawAnswer = answers[pos];
    const selected = isValidOptionIndex(rawAnswer, optionCount) ? rawAnswer : null;

    validIndices.push(qIdx);
    normalizedAnswers.push(selected);

    const correctIdxValid = isValidOptionIndex(q.correctIndex, optionCount);
    const isCorrect = selected !== null && correctIdxValid && selected === q.correctIndex;

    if (selected === null) {
      unansweredCount += 1;
    } else if (isCorrect) {
      correctCount += 1;
    } else {
      incorrectCount += 1;
    }

    const matchedTopic = findReliableTopicForQuestion(qIdx, timeline, questions);
    if (matchedTopic) {
      const entry = topicStats.get(matchedTopic.order) ?? {
        topicOrder: matchedTopic.order,
        topicTitle: matchedTopic.topic,
        missedCount: 0,
        totalCount: 0,
      };
      entry.totalCount += 1;
      if (!isCorrect) {
        entry.missedCount += 1;
      }
      topicStats.set(matchedTopic.order, entry);
    }
  }

  const total = validIndices.length;
  const accuracyPercent = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const weakTopics = Array.from(topicStats.values())
    .filter((t) => t.missedCount > 0)
    .sort((a, b) => b.missedCount - a.missedCount);

  const safeDuration =
    typeof durationSeconds === "number" && Number.isFinite(durationSeconds) && durationSeconds >= 0
      ? Math.round(durationSeconds)
      : null;

  return {
    id,
    completedAt,
    mode,
    questionIndices: validIndices,
    answers: normalizedAnswers,
    score: correctCount,
    total,
    correctCount,
    incorrectCount,
    unansweredCount,
    accuracyPercent,
    durationSeconds: safeDuration,
    shuffled,
    weakTopics,
  };
}

export function sanitizeQuizAttemptRecord(
  raw: unknown,
  questionCount: number
): QuizAttemptRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== "string" || !r.id.trim()) return null;
  if (typeof r.completedAt !== "string" || Number.isNaN(Date.parse(r.completedAt))) return null;
  if (r.mode !== "practice" && r.mode !== "exam") return null;

  if (!Array.isArray(r.questionIndices) || !Array.isArray(r.answers)) return null;
  if (r.questionIndices.length === 0 || r.questionIndices.length !== r.answers.length) {
    return null;
  }

  const questionIndices: number[] = [];
  const answers: (number | null)[] = [];
  for (let i = 0; i < r.questionIndices.length; i += 1) {
    const qIdx = r.questionIndices[i];
    if (typeof qIdx !== "number" || !Number.isInteger(qIdx) || qIdx < 0 || qIdx >= questionCount) {
      return null;
    }
    const ans = r.answers[i];
    const cleanAns =
      typeof ans === "number" && Number.isInteger(ans) && ans >= 0 ? ans : null;
    questionIndices.push(qIdx);
    answers.push(cleanAns);
  }

  const total = questionIndices.length;
  const score =
    typeof r.score === "number" && Number.isInteger(r.score) && r.score >= 0 && r.score <= total
      ? r.score
      : null;
  const correctCount =
    typeof r.correctCount === "number" &&
    Number.isInteger(r.correctCount) &&
    r.correctCount >= 0 &&
    r.correctCount <= total
      ? r.correctCount
      : score;
  const incorrectCount =
    typeof r.incorrectCount === "number" &&
    Number.isInteger(r.incorrectCount) &&
    r.incorrectCount >= 0 &&
    r.incorrectCount <= total
      ? r.incorrectCount
      : null;
  const unansweredCount =
    typeof r.unansweredCount === "number" &&
    Number.isInteger(r.unansweredCount) &&
    r.unansweredCount >= 0 &&
    r.unansweredCount <= total
      ? r.unansweredCount
      : null;

  if (score === null || correctCount === null || incorrectCount === null || unansweredCount === null) {
    return null;
  }
  if (correctCount + incorrectCount + unansweredCount !== total) {
    return null;
  }

  const accuracyPercent =
    typeof r.accuracyPercent === "number" &&
    Number.isFinite(r.accuracyPercent) &&
    r.accuracyPercent >= 0 &&
    r.accuracyPercent <= 100
      ? Math.round(r.accuracyPercent)
      : Math.round((correctCount / total) * 100);

  const durationSeconds =
    typeof r.durationSeconds === "number" &&
    Number.isFinite(r.durationSeconds) &&
    r.durationSeconds >= 0
      ? Math.round(r.durationSeconds)
      : null;

  const weakTopics: QuizAttemptWeakTopic[] = Array.isArray(r.weakTopics)
    ? r.weakTopics.filter((item): item is QuizAttemptWeakTopic => {
        if (!item || typeof item !== "object") return false;
        const w = item as Record<string, unknown>;
        return (
          typeof w.topicOrder === "number" &&
          Number.isInteger(w.topicOrder) &&
          typeof w.topicTitle === "string" &&
          typeof w.missedCount === "number" &&
          Number.isInteger(w.missedCount) &&
          w.missedCount > 0 &&
          typeof w.totalCount === "number" &&
          Number.isInteger(w.totalCount) &&
          w.totalCount >= w.missedCount
        );
      })
    : [];

  return {
    id: r.id,
    completedAt: r.completedAt,
    mode: r.mode,
    questionIndices,
    answers,
    score,
    total,
    correctCount,
    incorrectCount,
    unansweredCount,
    accuracyPercent,
    durationSeconds,
    shuffled: Boolean(r.shuffled),
    weakTopics,
  };
}

function parseTimestampMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function computeQuizAnalytics(attempts: readonly QuizAttemptRecord[]): QuizAnalytics | null {
  if (attempts.length === 0) return null;

  const sorted = attempts
    .slice()
    .sort((a, b) => parseTimestampMs(b.completedAt) - parseTimestampMs(a.completedAt));

  const latest = sorted[0];
  let best = sorted[0];
  let accuracySum = 0;

  const weakMap = new Map<
    number,
    { topicOrder: number; topicTitle: string; totalMissed: number; totalAsked: number }
  >();

  for (const attempt of sorted) {
    accuracySum += attempt.accuracyPercent;
    if (
      attempt.accuracyPercent > best.accuracyPercent ||
      (attempt.accuracyPercent === best.accuracyPercent && attempt.score > best.score)
    ) {
      best = attempt;
    }

    for (const weak of attempt.weakTopics) {
      const existing = weakMap.get(weak.topicOrder) ?? {
        topicOrder: weak.topicOrder,
        topicTitle: weak.topicTitle,
        totalMissed: 0,
        totalAsked: 0,
      };
      existing.totalMissed += weak.missedCount;
      existing.totalAsked += weak.totalCount;
      weakMap.set(weak.topicOrder, existing);
    }
  }

  let accuracyTrend: QuizAnalytics["accuracyTrend"] = null;
  if (sorted.length >= 2) {
    const chronological = sorted.slice().reverse();
    const first = chronological[0].accuracyPercent;
    const last = chronological[chronological.length - 1].accuracyPercent;
    const deltaPercent = last - first;
    const direction =
      deltaPercent >= 5 ? "improving" : deltaPercent <= -5 ? "declining" : "steady";
    accuracyTrend = {
      deltaPercent,
      direction,
      recentAccuracies: chronological.map((a) => a.accuracyPercent),
    };
  }

  const weakTopics = Array.from(weakMap.values()).sort(
    (a, b) => b.totalMissed - a.totalMissed
  );

  return {
    totalAttempts: sorted.length,
    latestScore: latest.score,
    latestTotal: latest.total,
    latestAccuracy: latest.accuracyPercent,
    bestScore: best.score,
    bestTotal: best.total,
    bestAccuracy: best.accuracyPercent,
    averageAccuracy: Math.round(accuracySum / sorted.length),
    accuracyTrend,
    weakTopics,
  };
}

export function formatDurationSeconds(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}
