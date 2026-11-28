# SyllabusAI — Interactive Student Learning Nexus

Turn any syllabus, PDF, markdown document, image, or messy lecture notes into a structured study timeline, spaced-repetition flashcards, instantly graded practice/exam quizzes, and a persistent personal study workspace.

## Core Capabilities

- **AI Study Suite Generation (`POST /api/generate`):** Server-side Gemini pipeline using structured JSON outputs (`responseSchema`) with automatic model fallback configured in `lib/gemini-config.ts`:
  1. `gemini-3.1-flash-lite` (Google Gemini 3.1 Flash Lite)
  2. `gemini-3.8-flash` (Google Gemini 3.8 Flash)
  3. `gemini-3-flash-preview` (Google Gemini 3 Flash Preview)
- **Study Workspace & Timeline:** Multi-plan dashboard, interactive topic timeline with status tracking (`pending` / `in_progress` / `completed`), difficulty & revision flags, search/filter/sort, and structured multi-note topic editor.
- **Spaced-Repetition Flashcards:** 3D flip cards, keyboard shortcuts (`Space`, `ArrowLeft`, `ArrowRight`), shuffle, topic filter, mastery tracking, and scheduled spaced-repetition intervals.
- **Quiz Engine (Practice & Exam Modes):** Question navigator, review flags, elapsed timer (paused automatically when switching tabs), submission confirmation, detailed results review, retry incorrect/unanswered/topic flows, and multi-attempt history.
- **Study Analytics & Insights:** Real local study metrics, quiz trend chart, flashcard mastery breakdown, weak-topic corroboration analysis, and 28-day activity calendar.
- **Personal Saved Workspace:** Unified view of topic notes, shuffle-safe bookmarks (for topics, flashcards, and quiz questions), and validated external `http://` / `https://` study resources.

## Local Setup

1. **Get a Gemini API key:** Visit [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Configure environment variables:** Copy `.env.example` to `.env.local` and set your server-side key:
   ```bash
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
   > Never prefix `GEMINI_API_KEY` with `NEXT_PUBLIC_` or commit `.env.local`.
4. **Run locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Deployment Notes (Vercel)

1. Push to GitHub and import the repository into [Vercel](https://vercel.com).
2. Add `GEMINI_API_KEY` under **Project Settings → Environment Variables**.
3. **Runtime & Timeout Compatibility:** `app/api/generate/route.ts` uses `runtime = "nodejs"` with `maxDuration = 60` and an internal `52s` cumulative route budget across fallback attempts. Note that Vercel Hobby plans default to shorter function execution limits unless Fluid Compute / Pro `maxDuration` applies.
4. **Upload Limits & Security:** Inline file uploads are capped at `4 MB` (`120,000` characters for pasted/text files) on both client and server to stay within Vercel's `4.5 MB` serverless body limit. Uploaded binary files are validated via magic bytes (`%PDF-`, PNG, JPEG, GIF, WEBP, HEIC/HEIF) and processed transiently in memory—never saved on the server filesystem.
5. **Rate Limiting Caveat:** `lib/rate-limit.ts` provides a best-effort in-memory per-IP limit (`12 requests / 10 minutes`). Because serverless containers do not share memory across instances or cold starts, configure Vercel Firewall / WAF rules or Redis-backed rate limiting for high-traffic public production.

## Privacy & Data Handling

- **What is sent externally:** When you submit a syllabus file or pasted text for generation, its content is sent server-side to the Google Gemini API solely to build your study suite. SyllabusAI does not log your syllabus text, filenames, notes, or API keys.
- **What stays local:** All generated study plans, topic progress, notes, bookmarks, saved links, flashcard reviews, quiz history, and analytics are stored exclusively in your browser's `localStorage` (`syllabusai.store.v1`) with cross-tab synchronization—there is no SyllabusAI server database or user account.
- **Browser storage limits:** Clearing browser site storage removes your saved study plans, and data does not sync across separate browsers or devices.

## Verification Scripts

```bash
npx tsc --noEmit   # TypeScript check
npm run lint       # ESLint check
npm test           # Vitest + React Testing Library suite
npm run build      # Production Next.js build
```
