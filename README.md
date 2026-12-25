# Mock exams: TOEFL iBT 2026-style practice

A local app with 25 original adaptive mock tests: Reading, Listening, Writing and Speaking.

**This is an unofficial simulator.** It is not affiliated with ETS. All scores are "AI-estimated TOEFL practice scores". Routing and scoring are approximations, not ETS's proprietary method.

## Start

You need Windows with [Node.js](https://nodejs.org) 20.9 or newer. Run these in the project folder:

```powershell
npm install
```
```powershell
npx prisma migrate dev
```
```powershell
npm run dev
```

Next time, double-click **Start Mock Exams.cmd** in the project folder. It starts the app and opens the browser.

Open http://localhost:3000. The install step creates `.env`, and the migrate step loads all 25 tests.

### Once per computer

Recordings and the speech model are in `data/`, which is not in git. A fresh clone needs both. They need internet once and work offline afterwards.

```powershell
npm run audio:generate
```
```powershell
npm run whisper:setup
```

- `audio:generate` creates 1,275 recordings (about 170 MB). You can stop it and run it again; it only creates what is missing. `npm run audio:generate -- 1 2` does tests 1 and 2 only.
- A test does not start while any of its recordings is missing or damaged. `npm run audio:verify` checks all files.
- `whisper:setup` downloads the speech recognition model (about 76 MB) from huggingface.co.

For a faster app, run `npm run build` once, then `npm start` instead of `npm run dev`.

## AI evaluation

Reading, Listening, Build a Sentence, and Listen and Repeat are scored without AI. The email, the discussion and the interview need a provider. Without one, those answers are saved and marked "not evaluated"; you can evaluate them later from the report.

**Free setup with Google Gemini:**

1. Create a key at https://aistudio.google.com/apikey.
2. In `.env`, set `GEMINI_API_KEY=` to your key.
3. Restart the app. Settings then shows "Google Gemini".

You need only this one key. On the free tier, Google may use what you send to improve its products, and human reviewers may read it, so keep personal details out of your practice answers. Google's [terms](https://ai.google.dev/gemini-api/terms) require you to be 18 or older. The free tier has request limits; if you reach one, your answers stay saved and you can evaluate them later.

All settings in `.env`:

| Setting | Meaning |
|---|---|
| `GEMINI_API_KEY` | Google Gemini, free tier available. `GEMINI_MODEL` selects the model. `GEMINI_FALLBACK_MODELS` are used when it is busy or its limit is reached. |
| `GEMINI_PRONUNCIATION` | `on` also sends your voice recordings to Gemini to assess pronunciation. Off by default. |
| `ANTHROPIC_API_KEY` | Optional and paid: Claude. |
| `OPENAI_API_KEY` | Optional and paid. Also enables pronunciation assessment from audio. |
| `AI_PROVIDER` | `gemini`, `anthropic`, `openai` or `none`. Empty uses the first key found, in that order. |
| `STT_PROVIDER` | `local` (offline Whisper), `openai` or `none`. |
| `TTS_PROVIDER` | `edge`, or `piper` for offline generation. Piper also needs `PIPER_PATH` and `PIPER_VOICES_DIR`. |

Keys stay on the server and are never sent to the browser. When a provider is set, your written answers and transcripts are sent to it. Recordings are sent only with `GEMINI_PRONUNCIATION=on` or an OpenAI key.

**Pronunciation:** a transcript cannot show pronunciation. Unless recordings are assessed directly, the Speaking report says that it is transcript-based and incomplete.

## Modes

- **Strict Exam Mode**: server-side timers, automatic submission, automatic routing. Each recording plays once, with no transcripts and no return to Module 1. The clock keeps running if you refresh or close the page. In Listening it stops while a recording plays and shows only your answering time.
- **Practice Mode**: no time limit, replays, answer checks with explanations, and a choice of sections and route. Practice results do not appear in the progress charts.

| Section | Items | Time |
|---|---|---|
| Reading | 35, then 15 | 21 min, then 9 min |
| Listening | 30, then 17 | 18 min, then 7 min (Lower) or 11 min (Upper), including the recordings |
| Writing | 10 sentences, email, discussion | 6, 7 and 10 min |
| Speaking | 7 repeats, 4 interview questions | 8 min |

Module and section times follow the [ETS 2026 test specification](https://www.ets.org/content/dam/ets-org/pdfs/toefl/toefl-ibt-test-specifications-2026.pdf). The split of the 23 Writing minutes is set by this app. ETS lists the time of a whole Listening module, so the app subtracts the length of the recordings to get the answering time. ETS does not say there how its clock behaves during audio; stopping it is a choice of this app.

## Routing and scoring

You can change every value below in **Settings**. The defaults are in [src/lib/config.ts](src/lib/config.ts).

1. **Difficulty weights.** Each objective item has a difficulty from 1 to 5, which counts 0.8, 0.9, 1.0, 1.15 or 1.3 points.
2. **Routing.** If you earn at least 60% of the weighted points in Module 1, you get the Upper module; otherwise the Lower one. Reading and Listening are routed separately.
3. **Reading and Listening bands.** Weighted accuracy over both modules is looked up in a table for your route:

   | Route | 6.0 | 5.5 | 5.0 | 4.5 | 4.0 | 3.5 | 3.0 | 2.5 | 2.0 | 1.5 |
   |---|---|---|---|---|---|---|---|---|---|---|
   | Upper, from | 94% | 86% | 77% | 67% | 56% | 45% | 0% | | | |
   | Lower, from | | | | 88% | 76% | 64% | 52% | 40% | 28% | 15% |

4. **Writing.** Build a Sentence 25%, email 35%, discussion 40%.
5. **Speaking.** Listen and Repeat 40% (share of words repeated), interview 60%.
6. **Overall.** The mean of the four sections, rounded to the nearest half band.

The threshold and the tables are design choices of this app, not calibrated against real TOEFL results. Reports show raw score, accuracy, difficulty-adjusted score and band separately.

## Your data

Everything is in `data/`:

| Path | Content |
|---|---|
| `data/toefl.db` | All attempts, answers and scores |
| `data/recordings/test-01/attempt-001/` | Your recordings |
| `data/writing/` | Copies of your written answers |
| `data/backups/` | Database backups |

A retake creates a new attempt and never replaces an old one. AI corrections are stored next to your original text, never over it.

**Back up** in Settings or with `npm run db:backup`. This covers the database only, so copy `data/recordings` as well. **Restore:** stop the app and copy a backup over `data/toefl.db`. **Export** CSV, JSON, writing and recordings from a report or from Settings.

## Development

| Command | Purpose |
|---|---|
| `npm test` | Unit, exam engine and evaluation tests |
| `npm run build`, then `npm run test:e2e` | A complete exam in Edge or Chrome, about 4 minutes |
| `npm run content:validate` | Checks structure, keys, spelling and duplicates in all tests |
| `npm run typecheck` | TypeScript |

Tests are JSON files in `content/tests`, written to [content/blueprint.json](content/blueprint.json) and [content/AUTHORING.md](content/AUTHORING.md). After an edit, run `npm run seed` and `npm run audio:generate`.

Results of all checks, and what is not tested, are in [TESTING.md](TESTING.md). Progress by phase is in [CHECKLIST.md](CHECKLIST.md).

## Problems

- **"Audio recordings are missing or damaged"**: run `npm run audio:generate`.
- **Microphone blocked**: allow it for localhost in the browser, and in Windows under Settings > Privacy & security > Microphone. Test it in the app's Settings.
- **Recordings not transcribed**: run `npm run whisper:setup`, then choose "Evaluate now" in the report.
- **Port 3000 is busy**: `npm run dev -- -p 3001`.
