# BriefReady — Vercel-Ready Edition

BriefReady turns scattered client requests into structured, evidence-backed draft briefs. Every confirmed and unclear finding is locked to an exact quote in the original request using **Evidence Lock**, and every completed analysis is saved in **Analysis History**.

## Key Features
- **Evidence-Locked Analysis:** Separates confirmed facts, unclear wording, and missing blocking decisions. Optional server-side Gemini extraction (`GEMINI_API_KEY`) is strictly validated against the original text; without a key, BriefReady runs its verified deterministic rule engine.
- **Analysis History Dashboard:** Click **History** in the header to search, view full details (timestamps, original input, identified issues, brief, checklist, questions, change log), reopen into the editor, and delete records.
- **Persistence:** Saves automatically in **Firebase Firestore** per signed-in user (Google Sign-In) with hardened security rules (`firestore.rules`), and persists in browser storage when signed out. Local records can be synced to your cloud account after signing in.
- **Client Reply Merge:** Paste a client reply to surface proposals, conflicts, and unassigned statements. Nothing is applied until you accept it.
- **Vercel Deployment Ready:** Includes Vite frontend build configuration plus TypeScript serverless endpoints under `api/` (`api/health.ts`, `api/analyse.ts`, `api/merge-reply.ts`) and `vercel.json`.

## Local Development

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables
Set these in `.env` locally or in your Vercel project settings:
- `GEMINI_API_KEY` *(optional)* — enables server-side Gemini candidate extraction (still verified through Evidence Lock).

## Deploy to Vercel
1. Upload/import this project folder into Vercel (Framework Preset: **Vite**).
2. Add `GEMINI_API_KEY` in **Settings → Environment Variables** if you want AI-assisted extraction.
3. Deploy. Verify:
   - `GET /api/health` returns `{ "ok": true, ... }`
   - Home page loads, analyses requests, and saves to **History**.

## Run Tests

```bash
npm test
npm run lint
npm run build
```
