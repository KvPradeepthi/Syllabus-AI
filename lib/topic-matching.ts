import type { Flashcard, QuizQuestion, TimelineItem } from "@/lib/types";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "about",
  "your",
  "what",
  "when",
  "where",
  "which",
  "how",
  "why",
  "are",
  "was",
  "were",
  "will",
  "have",
  "has",
  "had",
  "not",
  "but",
  "can",
  "use",
  "using",
  "used",
  "study",
  "review",
  "learn",
  "topic",
  "chapter",
  "week",
  "day",
  "unit",
  "part",
  "introduction",
  "intro",
  "overview",
  "basics",
]);

function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));

  return Array.from(new Set(tokens));
}

function countOverlap(topicKeywords: readonly string[], targetText: string): number {
  if (topicKeywords.length === 0) return 0;
  const targetTokens = new Set(extractKeywords(targetText));
  let matches = 0;
  for (const kw of topicKeywords) {
    if (targetTokens.has(kw)) {
      matches += 1;
    }
  }
  return matches;
}

export type RelatedStudyItems = {
  flashcards: Array<{ index: number; card: Flashcard }>;
  quizQuestions: Array<{ index: number; question: QuizQuestion }>;
};

export function findRelatedStudyItems(
  item: TimelineItem,
  flashcards: readonly Flashcard[],
  quiz: readonly QuizQuestion[]
): RelatedStudyItems {
  const topicText = [item.topic, item.summary, ...(item.subtopics ?? [])].join(" ");
  const topicKeywords = extractKeywords(item.topic);
  const fallbackKeywords = topicKeywords.length > 0 ? topicKeywords : extractKeywords(topicText);

  const matchedCards = flashcards
    .map((card, index) => ({
      index,
      card,
      score: countOverlap(fallbackKeywords, `${card.front} ${card.back}`),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ index, card }) => ({ index, card }));

  const matchedQuiz = quiz
    .map((question, index) => ({
      index,
      question,
      score: countOverlap(
        fallbackKeywords,
        `${question.question} ${question.options.join(" ")} ${question.explanation}`
      ),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ index, question }) => ({ index, question }));

  return {
    flashcards: matchedCards,
    quizQuestions: matchedQuiz,
  };
}
