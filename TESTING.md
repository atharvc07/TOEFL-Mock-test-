# Testing report

22 December 2026, Windows 11, Node.js 22.22.0.

| Check | Result |
|---|---|
| `npm run typecheck` | No errors |
| `npm test` | 32 of 32 passed |
| `npm run build` | Succeeds, no warnings |
| `npm run test:e2e` | 24 of 24 checks passed |
| `npm run content:validate` | 25 tests valid, 1,850 texts compared for duplicates |
| `npm run audio:verify` | 1,275 of 1,275 recordings intact |
| Install, migrate and start in an empty copy | Works. A test without recordings is refused with the command that fixes it |

The browser test completes one full strict exam (Test 01), then checks the report, exports, retake, practice, timers, backup and settings. It uses a temporary database.

## The 20 requested checks

| # | Check | Result | How |
|---|---|---|---|
| 1 | All 25 tests appear | Pass | Browser |
| 2 | Four sections in every test | Pass | Database query over all tests |
| 3 | Reading Router, Lower, Upper | Pass | 35, 15 and 15 items in every test |
| 4 | Listening Router, Lower, Upper | Pass | 30, 17 and 17 items in every test |
| 5 | Reading routing | Pass | Browser (Upper), unit tests at the threshold |
| 6 | Listening routing is independent | Pass | Browser: Reading Upper, Listening Lower in one exam |
| 7 | Module timers | Pass | Engine test: the Listening clock stops while a recording plays. Browser: one-minute warning, automatic submission, next module starts |
| 8 | Refresh does not reset timers | Pass | Browser |
| 9 | Answers are stored | Pass | Browser: 22 of 47 Listening answers correct, exactly as chosen |
| 10 | Listening audio | Pass | Browser: 32 recordings played to the end, at high speed |
| 11 | Microphone | Pass, simulated | Browser with a recorded voice as microphone |
| 12 | Recordings are stored | Pass | 11 files in the attempt folder |
| 13 | Writing is stored | Pass | Text identical to what was typed |
| 14 | AI evaluation when configured | Pass with Gemini, small sample | Real Gemini scored one sample email and one synthetic recording. Full exams used a simulated AI |
| 15 | Objective grading | Pass | Engine and unit tests, browser |
| 16 | Score reports | Pass | Browser |
| 17 | History is preserved | Pass | Engine test and browser |
| 18 | Retake | Pass | Browser: attempt 2 is created, attempt 1 stays |
| 19 | Database backup | Pass | Browser and evaluation test |
| 20 | Starts on Windows | Pass | Clean copy on this computer |

## Content review

- Separate AI reviewers answered the objective questions without seeing the keys. They agreed with 2,221 of 2,225 keys. Three differences were reviewer errors. One was an ambiguous question in Test 24, which was rewritten and rechecked, but not by an independent reviewer.
- Statements that reviewers marked as inaccurate were corrected.
- Listening uses the ETS module times including audio. After the recordings, at least 10 seconds of answering time per question remain in every module.

## Problems found and fixed during testing

- Moving on in Listening could reject a whole batch of answers and block "Submit module".
- An answer typed less than a second before a refresh could be missing from the page and later be replaced by a blank.
- A refresh was counted as leaving the exam window.
- A busy Gemini model delayed scoring and was reported as a connection problem. The app now tries other free models.

## Not tested

- **A full exam scored by the real Gemini.** Real requests covered one email and one recording; the discussion and interview were scored only by a stand-in. The email had five planted grammar errors and all were found, but two Gemini models differed by about half a band. During the test Google often answered "high demand", so scoring can take several minutes.
- **Anthropic with a real key.**
- **All OpenAI functions**: evaluation, transcription and pronunciation.
- **Piper.** All recordings were made with Edge TTS.
- **A real microphone and a real voice.** Speech recognition was correct for a clear synthetic voice; a learner's accent may give more errors.
- **A complete exam at normal speed.** Recordings were played fast during the browser test.
- **The 5-minute warning, and Reading Lower and Listening Upper in the browser.** These routes use the same screens as the tested ones.
- **Facts in the passages** were reviewed by AI, not checked against sources.
- **Difficulty and bands** are not calibrated against real TOEFL results. No person has reviewed the 25 tests.
