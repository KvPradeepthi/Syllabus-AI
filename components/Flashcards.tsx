"use client";

import { useState } from "react";
import { Flashcard } from "@/lib/types";

export default function Flashcards({ cards }: { cards: Flashcard[] }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<Set<number>>(new Set());

  if (!cards || cards.length === 0) {
    return (
      <div className="rounded-xl border border-ink-line p-8 text-center text-paper-dim">
        <p className="font-mono text-sm">No flashcards available.</p>
      </div>
    );
  }

  const card = cards[index];
  const points = known.size * 10;
  const allMastered = cards.length > 0 && known.size === cards.length;

  function next(markKnown?: boolean) {
    if (markKnown) {
      setKnown((prev) => {
        const nextSet = new Set(prev);
        nextSet.add(index);
        return nextSet;
      });
    }
    setFlipped(false);
    setTimeout(() => {
      setIndex((i) => (i + 1) % cards.length);
    }, 150);
  }

  function prev() {
    setFlipped(false);
    setTimeout(() => setIndex((i) => (i - 1 + cards.length) % cards.length), 150);
  }

  if (allMastered) {
    return (
      <div className="rounded-xl border border-teal/40 bg-teal/10 p-8 text-center max-w-md mx-auto">
        <span className="text-4xl">🎉</span>
        <h3 className="font-display text-xl font-semibold text-paper mt-4">All Cards Mastered!</h3>
        <p className="text-sm text-paper-dim mt-2 leading-relaxed">
          You've successfully studied every flashcard in this suite. Total score: {points} points.
        </p>
        <button
          onClick={() => {
            setKnown(new Set());
            setIndex(0);
          }}
          className="mt-6 font-mono text-xs uppercase tracking-wide border border-teal/40 hover:border-teal rounded-lg px-4 py-2 transition-colors text-teal"
        >
          Reset cards & Study Again
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-baseline justify-between mb-6">
        <h2 className="font-display text-2xl font-semibold text-paper">Flashcards</h2>
        <span className="font-mono text-xs text-paper-dim">
          {known.size} / {cards.length} mastered · {points} pts
        </span>
      </div>

      <div
        className={`card-flip relative w-full h-64 mx-auto max-w-sm sm:max-w-md cursor-pointer ${
          flipped ? "card-flipped" : ""
        }`}
        style={{ perspective: "1000px" }}
        onClick={() => setFlipped((f) => !f)}
      >
        <div className="card-flip-inner relative w-full h-full" style={{ transformStyle: "preserve-3d" }}>
          <div className="card-face absolute inset-0 rounded-2xl bg-ink-raised border border-ink-line p-6 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-[10px] uppercase tracking-widest text-highlighter mb-3">
              Question
            </span>
            <p className="font-display text-lg text-paper leading-snug">{card.front}</p>
            <span className="absolute bottom-4 text-xs text-paper-dim font-mono">tap to flip</span>
          </div>
          <div className="card-face card-back absolute inset-0 rounded-2xl bg-highlighter/10 border border-highlighter/40 p-6 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-[10px] uppercase tracking-widest text-highlighter mb-3">
              Answer
            </span>
            <p className="font-display text-lg text-paper leading-snug">{card.back}</p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 sm:gap-3 mt-6">
        <button
          onClick={prev}
          className="rounded-full border border-ink-line px-3 sm:px-4 py-2 text-xs sm:text-sm text-paper-dim hover:border-paper-dim transition-colors"
        >
          ← Prev
        </button>
        <button
          onClick={() => next(false)}
          className="rounded-full border border-ink-line px-3 sm:px-4 py-2 text-xs sm:text-sm text-paper-dim hover:border-paper-dim transition-colors"
        >
          Skip
        </button>
        <button
          onClick={() => next(true)}
          className="rounded-full bg-teal text-ink px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium hover:opacity-90 transition-opacity"
        >
          I know this ✓
        </button>
      </div>
    </div>
  );
}
