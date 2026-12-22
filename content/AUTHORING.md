# Authoring guide for `content/tests/test-NN.json`

One JSON file per test. Exact shape: `src/lib/content/schema.ts`. Topics: the matching entry in `content/blueprint.json` (use every listed topic, in the listed slot; `title` comes from there too).

All material must be **original** and factually accurate. Never copy ETS or prep-site text. American or neutral English spelling; the academic content must be true (real mechanisms, no invented studies, people or statistics presented as fact; vague attributions such as "one study" are only allowed for findings that really exist).

## Shape

```
number, title, topics[4+]  (short subject labels)
reading.router   completeWords[2]  dailyLife[2q item, 3q item]  academic[2 x 5q]
reading.lower    completeWords[1]  dailyLife[2q item, 3q item]
reading.upper    completeWords[1]  academic[1 x 5q]
listening.router respond[12] conversations[3 x 2q] announcements[2 x 2q] talks[2 x 4q]
listening.lower  respond[9]  conversations[2 x 2q] announcements[2 x 2q]
listening.upper  respond[3]  conversations[2 x 2q] announcements[1 x 2q] talks[2 x 4q]
writing          build[10] email discussion
speaking         repeat (7 sentences) interview (4 questions)
```

Question object: `{"q","skill","answer","wrong":[3],"why","d"}`. Always put the correct text in `answer`; the app shuffles. `d` is difficulty 1-5.

## Rules per task

- **completeWords** `{title, subject, text, d}`: one paragraph, 65-100 words, clear cohesive academic prose. The app leaves sentence 1 intact, then removes the second half of every second eligible word until there are 10 gaps. Keep sentence 1 short (8-15 words) and avoid names, numbers and rare words in sentences 2-4. Run `--gaps` and make sure every gap has exactly one sensible completion.
- **dailyLife** `{kind, title, text, questions}`: 50-150 words, realistic layout with `\n` line breaks (From/To/Subject for emails, dates, bullet lines). Questions: main purpose, detail, inference, vocabulary, context.
- **academic** `{title, subject, text, questions}`: 190-300 words, 2-4 paragraphs separated by `\n\n`. Vary skills across the 5 questions: main_idea, detail, inference, purpose, vocabulary, relationship, insertion, organisation. Across the test's 3 passages include at least one `insertion` and one `organisation` question.
  - `insertion`: the passage contains the markers `[A] [B] [C] [D]`, each once, at sentence boundaries. `q` is: `Where would the following sentence best fit in the passage? "…"`. `answer` is e.g. `"[C]"`, `wrong` the other three. Only one position may work (use pronoun / connector links).
  - `vocabulary`: `The word "X" in the passage is closest in meaning to` with X appearing in the text.
- **respond** `{say, answer, wrong[3], why, d}`: one natural spoken line (5-20 words) and four short replies. Mix wh-questions, yes/no, indirect requests, complaints, invitations, statements needing an implied reply. The best reply is often indirect; distractors echo words from the prompt or answer a different question, but must be clearly wrong.
- **conversations** `{title, setting, speakers[{name, role, voice:"F"|"M"}], lines[[name, text]], questions[2]}`: 8-12 turns, 100-190 words, natural speech with contractions and hesitation where it fits. Usually one F and one M voice. `name` is only used internally; give the listener context in the speech. `setting` is shown on screen, so it must not reveal answers (e.g. "Listen to a conversation between a student and a librarian.").
- **announcements** `{title, setting, voice, text, questions[2]}`: 65-130 words, spoken style.
- **talks** `{title, subject, voice, text, questions[4]}`: 180-280 words, spoken lecture style with an explanation, an example, and a comparison or cause-effect link. `title` is not shown during the exam. Skills: main_idea, detail, inference, function, relationship, attitude, prediction, organisation.
- Listening text is read by a speech synthesiser: write numbers, times and abbreviations the way they are said ("three thirty", "Professor Lee"), no brackets or symbols.
- **build** `{context, chunks, extra?, answer, alternatives, why, d}`: `context` is the other speaker's line, `answer` a full reply sentence of 7-14 words. `chunks` are 5-8 pieces of 1-3 words **in correct order, without punctuation**; joined with spaces they equal `answer` minus punctuation (commas included). First chunk in lower case unless it is "I". Cover: embedded questions (at least 4 of 10), relative clauses, passive, conditionals, reported speech, comparison. In 2-3 items add one `extra` chunk that does not belong. Check every other order of the chunks: if another is grammatical and natural, list the full sentence in `alternatives`.
- **email** `{situation, to, requirements[3-4], sample}`: situation 40-80 words in second person; requirements are the bullet points; `sample` is a strong 110-160 word reply with greeting and closing.
- **discussion** `{course, professor{name,text}, students[2]{name,text}, sample}`: professor 50-90 words ending in a question; the students take different positions in 35-60 words each; `sample` 110-150 words, adding a point neither student made.
- **repeat** `{scenario, voice, sentences[7]}`: growing from about 5 words to about 18-20.
- **interview** `{topic, intro, voice, questions[4]}`: connected; from personal experience to opinion to a demanding society-level question. `intro` is one or two spoken sentences.

## Quality bar

- Exactly one defensible answer per question. Distractors are plausible and wrong for a reason you could state; make them similar in length and style to the answer. The answer may be clearly the longest option in at most 40% of questions, so write distractors as fully as answers.
- `why` says briefly (1-2 sentences) why the answer is right, citing the text; never mention option letters or positions.
- Lower-route items are easier than upper-route items (lower `d` 1-3, upper `d` 3-5), but still realistic.
- Vary names (many cultures), openings, sentence patterns and situations. Do not reuse stock phrases between your own tests.

Check with: `npx tsx scripts/validate-content.ts N` and `npx tsx scripts/validate-content.ts --gaps N` and `--words N` (lists non-dictionary words; proper terms are fine).
