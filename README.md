# SyllabusAI — Interactive Student Learning Nexus

Upload a chaotic syllabus/notes → get a study timeline, flashcards, and an instantly-graded quiz.

## Setup (do this first, ~5 min)

1. **Get a free Gemini API key**: go to https://aistudio.google.com/apikey, sign in with a Google
   account, click "Create API key". No credit card needed.

2. **Install dependencies**:
   ```bash
   cd syllabusai
   npm install
   ```

3. **Add your key**: create a file called `.env.local` in the project root with:
   ```
   GEMINI_API_KEY=your_key_here
   ```

4. **Run it**:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000

## Deploying for the demo

Push to GitHub, import into Vercel (vercel.com), add `GEMINI_API_KEY` as an environment
variable in the Vercel project settings. Deploy takes about 2 minutes. Having a live URL
also protects you if venue Wi-Fi is dicey — you can screen-share from your phone's hotspot
as backup.

## What's already built

- `app/api/generate/route.ts` — server route that sends the uploaded PDF/text to
  `gemini-2.5-flash` using a strict JSON schema (`responseSchema`), so the model can't return
  malformed output mid-demo.
- `components/UploadZone.tsx` — drag-and-drop file upload + paste-text fallback.
- `components/Timeline.tsx`, `Flashcards.tsx`, `Quiz.tsx` — the three interactive views.
- Flashcards flip in 3D, quiz grades instantly client-side and shows explanations per question.

## Before you present (do these — they matter for judging)

1. **Test with 2-3 real, messy documents**, not just one clean sample. Scanned/multi-column
   PDFs are the biggest risk area.
2. **Record a 60-90 second backup video** of the full upload → timeline → flashcards → quiz
   flow, in case Wi-Fi or the API is flaky during your live slot.
3. **Add attribution** in your pitch: "Powered by Google Gemini 2.5 Flash" — the hackathon
   rules require transparent AI attribution.
4. If you have time left after the core flow works: add a progress bar / streak counter to the
   quiz for extra "gamified" polish — this is the last-priority item, don't start it until
   the core flow is bulletproof.

## Known limits to be upfront about if asked

- Handwritten/scanned notes with poor image quality may produce lower-quality timelines —
  Gemini's OCR is good but not perfect.
- Free tier rate limit is generous but not unlimited — don't spam-generate during testing
  right before your demo slot.
