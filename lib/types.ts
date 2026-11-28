export type TimelineItem = {
  order: number;
  topic: string;
  summary: string;
  estimatedMinutes: number;
  subtopics?: string[];
};

export type Flashcard = {
  front: string;
  back: string;
};

export type QuizQuestion = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export type StudySuite = {
  subject: string;
  timeline: TimelineItem[];
  flashcards: Flashcard[];
  quiz: QuizQuestion[];
  modelUsed?: string;
};
