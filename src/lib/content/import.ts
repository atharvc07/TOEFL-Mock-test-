/** Converts an authored test file into database rows. Answer keys and transcripts are kept in server-only columns. */
import type { Prisma } from "@prisma/client";
import { hashNumber, pickVoice, scriptHash, speakingRate, type AudioScript, type Segment } from "../audio/script";
import { pad } from "../paths";
import type { GapToken, PublicOption, Section, TaskType } from "../types";
import { buildCTest } from "./ctest";
import type { Mcq, TestContent } from "./schema";

export interface SecretData { audio?: AudioScript; transcript?: { speaker?: string; text: string }[]; title?: string; sample?: string; target?: string }
export type AnswerKey =
  | { type: "choice"; correct: string; text: string }
  | { type: "letters"; missing: string; word: string }
  | { type: "order"; accepted: string[]; chunks: Record<string, string> }
  | { type: "evaluated" };

interface Rows {
  test: Prisma.MockTestCreateManyInput;
  modules: Prisma.ModuleCreateManyInput[];
  stimuli: Prisma.StimulusCreateManyInput[];
  questions: Prisma.QuestionCreateManyInput[];
}

export function seededShuffle<T>(items: T[], seed: string): T[] {
  return items.map((v, i) => ({ v, k: hashNumber(`${seed}:${i}`) })).sort((a, b) => a.k - b.k).map((x) => x.v);
}
const difficultyLabel = (n: number) =>
  n <= 5 ? "Intermediate to upper-intermediate" : n <= 10 ? "Upper-intermediate" : n <= 15 ? "Advanced" : n <= 20 ? "Advanced to very advanced" : "Final-examination level";
const EMBEDDED = /\b(know|knows|knew|tell|told|wonder|wondering|wondered|ask|asked|asking|sure|remember|explain|explained|idea|out|see|decide|decided|understand|clear|check|matter)\b(\s\w+){0,2}\s\b(what|where|when|why|how|if|whether|who|which)\b/i;

export function toRows(t: TestContent, hash: string): Rows {
  const testId = `test-${pad(t.number)}`;
  const rows: Rows = {
    test: { id: testId, number: t.number, title: t.title, difficulty: difficultyLabel(t.number), topics: JSON.stringify(t.topics), hash },
    modules: [], stimuli: [], questions: [],
  };

  function makeModule(section: Section, kind: string) {
    const moduleId = `${testId}.${section.toLowerCase()}.${kind.toLowerCase()}`;
    rows.modules.push({ id: moduleId, testId, section, kind, position: rows.modules.length });
    let s = 0, q = 0;
    const stimulus = (taskType: TaskType, pub: object, secret: SecretData = {}) => {
      const id = `${moduleId}.s${pad(++s)}`;
      if (secret.audio) secret.transcript ??= secret.audio.segments.map((x) => ({ text: x.text }));
      rows.stimuli.push({
        id, moduleId, position: s, taskType, publicData: JSON.stringify(pub), secretData: JSON.stringify(secret),
        ttsHash: secret.audio ? scriptHash(secret.audio) : null,
      });
      return id;
    };
    const question = (stimulusId: string, taskType: TaskType, skill: string, difficulty: number, pub: object, key: AnswerKey, explanation: string) => {
      const id = `${moduleId}.q${pad(++q)}`;
      rows.questions.push({
        id, moduleId, stimulusId, position: q, taskType, skill, difficulty,
        publicData: JSON.stringify(pub), answerKey: JSON.stringify(key), explanation,
      });
      return id;
    };
    const choice = (stimulusId: string, taskType: TaskType, skill: string, d: number, prompt: string | undefined, answer: string, wrong: string[], why: string) => {
      const texts = skill === "insertion" ? [answer, ...wrong].sort() : seededShuffle([answer, ...wrong], `${moduleId}:${q}:${answer}`);
      const options: PublicOption[] = texts.map((text, i) => ({ id: "abcd"[i], text }));
      question(stimulusId, taskType, skill, d, { prompt, options }, { type: "choice", correct: options.find((o) => o.text === answer)!.id, text: answer }, why);
    };
    const mcqs = (stimulusId: string, taskType: TaskType, qs: Mcq[]) =>
      qs.forEach((x) => choice(stimulusId, taskType, x.skill, x.d, x.q, x.answer, x.wrong, x.why));
    const nextId = () => `${moduleId}.s${pad(s + 1)}`;
    const speak = (gender: "F" | "M", text: string, voice = pickVoice(gender, nextId())): Segment =>
      ({ voice, gender, rate: speakingRate(t.number, kind, nextId()), text });
    return { stimulus, question, choice, mcqs, speak, nextId, nextQuestionId: (offset: number) => `${moduleId}.q${pad(q + 1 + offset)}` };
  }

  for (const kind of ["router", "lower", "upper"] as const) {
    const src = t.reading[kind] as Partial<TestContent["reading"]["router"]>;
    const m = makeModule("READING", kind.toUpperCase());
    for (const c of src.completeWords!) {
      const { tokens, gaps } = buildCTest(c.text);
      const pub: GapToken[] = tokens.map((x) => x.t === "text" ? x : { t: "gap", questionId: m.nextQuestionId(x.index), shown: x.shown, length: x.missing.length });
      const id = m.stimulus("COMPLETE_WORDS", { title: c.title, tokens: pub }, { transcript: [{ text: c.text }] });
      gaps.forEach((g) => m.question(id, "COMPLETE_WORDS", "word_completion", c.d, { gap: g.index }, { type: "letters", missing: g.missing, word: g.word },
        `The complete word is "${g.word}".`));
    }
    for (const c of src.dailyLife ?? []) m.mcqs(m.stimulus("DAILY_LIFE", { kind: c.kind, title: c.title, text: c.text }), "DAILY_LIFE", c.questions);
    for (const c of src.academic ?? []) m.mcqs(m.stimulus("ACADEMIC_PASSAGE", { title: c.title, text: c.text }), "ACADEMIC_PASSAGE", c.questions);
  }

  for (const kind of ["router", "lower", "upper"] as const) {
    const src = t.listening[kind] as Partial<TestContent["listening"]["router"]>;
    const m = makeModule("LISTENING", kind.toUpperCase());
    src.respond!.forEach((c) => {
      const gender = hashNumber(m.nextId() + "g") % 2 ? "F" : "M";
      const id = m.stimulus("RESPOND", { setting: "Listen, then choose the best response." }, { audio: { segments: [m.speak(gender, c.say)] } });
      m.choice(id, "RESPOND", "response", c.d, undefined, c.answer, c.wrong, c.why);
    });
    const talks = (src.talks ?? []).map((c) => () => {
      const text = c.text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
      const voice = pickVoice(c.voice, m.nextId());
      const id = m.stimulus("TALK", { setting: `Listen to part of a talk in ${/^[aeiou]/i.test(c.subject) ? "an" : "a"} ${c.subject.toLowerCase()} class.` },
        { title: c.title, audio: { segments: text.map((p) => m.speak(c.voice, p, voice)) } });
      m.mcqs(id, "TALK", c.questions);
    });
    const anns = src.announcements!.map((c) => () => {
      const id = m.stimulus("ANNOUNCEMENT", { setting: c.setting }, { title: c.title, audio: { segments: [m.speak(c.voice, c.text)] } });
      m.mcqs(id, "ANNOUNCEMENT", c.questions);
    });
    for (const c of src.conversations!) {
      const voices = new Map<string, Segment>();
      for (const sp of c.speakers) voices.set(sp.name, m.speak(sp.voice, "", pickVoice(sp.voice, m.nextId() + sp.name, [...voices.values()].map((v) => v.voice))));
      const id = m.stimulus("CONVERSATION", { setting: c.setting }, {
        title: c.title,
        audio: { segments: c.lines.map(([n, text]) => ({ ...voices.get(n)!, text })) },
        transcript: c.lines.map(([speaker, text]) => ({ speaker, text })),
      });
      m.mcqs(id, "CONVERSATION", c.questions);
    }
    anns.forEach((f) => f());
    talks.forEach((f) => f());
  }

  const w = makeModule("WRITING", "SINGLE");
  t.writing.build.forEach((b) => {
    const id = w.stimulus("BUILD_SENTENCE", { context: b.context });
    const texts = seededShuffle([...b.chunks, ...(b.extra ? [b.extra] : [])], b.answer);
    const chunks = texts.map((text, i) => ({ id: `c${i}`, text }));
    const accepted = [b.answer, ...b.alternatives];
    w.question(id, "BUILD_SENTENCE", EMBEDDED.test(b.answer) ? "embedded_question" : "sentence_structure", b.d,
      { chunks, end: b.answer.slice(-1), hasExtra: !!b.extra },
      { type: "order", accepted, chunks: Object.fromEntries(chunks.map((c) => [c.id, c.text])) }, b.why);
  });
  const e = t.writing.email;
  w.question(w.stimulus("EMAIL", { situation: e.situation, to: e.to, requirements: e.requirements }, { sample: e.sample }), "EMAIL", "email", 3, {}, { type: "evaluated" }, "");
  const d = t.writing.discussion;
  w.question(w.stimulus("DISCUSSION", { course: d.course, professor: d.professor, students: d.students }, { sample: d.sample }), "DISCUSSION", "discussion", 4, {}, { type: "evaluated" }, "");

  const s = makeModule("SPEAKING", "SINGLE");
  const r = t.speaking.repeat, iv = t.speaking.interview;
  const rv = pickVoice(r.voice, testId + "repeat"), nv = pickVoice(iv.voice, testId + "interview");
  r.sentences.forEach((text, i) => {
    const id = s.stimulus("REPEAT", { scenario: r.scenario }, { target: text, audio: { segments: [s.speak(r.voice, text, rv)] } });
    s.question(id, "REPEAT", "repeat", Math.min(5, 1 + Math.ceil(i / 1.5)), {}, { type: "evaluated" }, "");
  });
  iv.questions.forEach((text, i) => {
    const spoken = i === 0 ? [iv.intro, text] : [text];
    const id = s.stimulus("INTERVIEW", { topic: iv.topic, question: text }, { audio: { segments: spoken.map((x) => s.speak(iv.voice, x, nv)) } });
    s.question(id, "INTERVIEW", "interview", 2 + i, {}, { type: "evaluated" }, "");
  });
  return rows;
}
