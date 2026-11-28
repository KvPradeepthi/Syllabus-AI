import { findRelatedStudyItems } from "@/lib/topic-matching";
import type { Flashcard, TimelineItem } from "@/lib/types";

export type FlashcardTopicMatch = {
  topic: TimelineItem;
  isRevision: boolean;
  matchScore: number;
};

/**
 * Finds the most reliable topic for a flashcard by reusing Phase 4's
 * `findRelatedStudyItems` matching logic. Returns null unless a topic
 * genuinely references the card, preferring revision-flagged topics on ties.
 */
export function findReliableTopicForCard(
  cardIndex: number,
  timeline: readonly TimelineItem[],
  flashcards: readonly Flashcard[],
  revisionTopicOrders: readonly number[]
): FlashcardTopicMatch | null {
  if (!timeline.length || cardIndex < 0 || cardIndex >= flashcards.length) {
    return null;
  }

  const revisionSet = new Set(revisionTopicOrders);
  let bestMatch: FlashcardTopicMatch | null = null;

  for (const topic of timeline) {
    const related = findRelatedStudyItems(topic, flashcards, []);
    const rankIndex = related.flashcards.findIndex((entry) => entry.index === cardIndex);
    if (rankIndex === -1) continue;

    // Higher score for top-ranked match; slight tie-breaker for revision-flagged topics
    const score = related.flashcards.length - rankIndex;
    const isRevision = revisionSet.has(topic.order);

    if (
      !bestMatch ||
      score > bestMatch.matchScore ||
      (score === bestMatch.matchScore && isRevision && !bestMatch.isRevision)
    ) {
      bestMatch = {
        topic,
        isRevision,
        matchScore: score,
      };
    }
  }

  return bestMatch;
}

/**
 * Returns flashcard indices matched to a specific timeline topic via `findRelatedStudyItems`.
 */
export function getFlashcardIndicesForTopic(
  topic: TimelineItem,
  flashcards: readonly Flashcard[]
): number[] {
  const related = findRelatedStudyItems(topic, flashcards, []);
  return related.flashcards.map((entry) => entry.index);
}
