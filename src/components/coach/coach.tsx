"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Mic, MicOff, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import type { PracticeFeedback, PracticeQuestion } from "@/server/ai/generators";
import { finishPractice, startPractice } from "@/server/coach/actions";

type Job = { id: string; title: string; company: string | null };

type Recogniser = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

/** Speech to text in the browser, where it's supported (Chrome, Edge, Safari). */
function useDictation(onText: (t: string) => void) {
  const rec = useRef<Recogniser | null>(null);
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
      setSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const toggle = () => {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = navigator.language || "en-GB";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) text += e.results[i]![0].transcript;
      if (text) onText(text.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };
  return { listening, supported, toggle };
}

const STARS = (n: number) => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);

export function Coach({ jobs, initial }: { jobs: Job[]; initial: string | null }) {
  const [job, setJob] = useState(initial && jobs.some((j) => j.id === initial) ? initial : (jobs[0]?.id ?? ""));
  const [session, setSession] = useState<{ id: string; questions: PracticeQuestion[] } | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState<PracticeFeedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dictation = useDictation((t) => setAnswers((a) => a.map((x, i) => (i === step ? `${x}${x && !x.endsWith(" ") ? " " : ""}${t}` : x))));

  const begin = () =>
    start(async () => {
      setError(null);
      setFeedback(null);
      const r = await startPractice(job);
      if (!r.ok) return setError(r.error);
      setSession(r.data!);
      setAnswers(r.data!.questions.map(() => ""));
      setStep(0);
    });
  const finish = () =>
    start(async () => {
      if (!session) return;
      setError(null);
      if (dictation.listening) dictation.toggle();
      const r = await finishPractice(session.id, answers);
      if (!r.ok) return setError(r.error);
      setFeedback(r.data!.feedback);
    });
  const reset = () => {
    setSession(null);
    setFeedback(null);
    setAnswers([]);
    setStep(0);
  };

  if (!jobs.length) {
    return (
      <div className="rounded-3xl bg-surface p-5 text-sm">
        <p className="font-black">Track a job first</p>
        <p className="mt-1 text-ink-soft">Practice questions are written for a specific job. Save a job from Discover or your Apply Pack, then come back.</p>
      </div>
    );
  }

  // 1. Choose the job.
  if (!session) {
    return (
      <div className="rounded-3xl bg-surface p-5">
        <label className="block text-sm font-bold" htmlFor="coach-job">
          Which interview are you practising for?
        </label>
        <select id="coach-job" value={job} onChange={(e) => setJob(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-line bg-canvas px-3 text-sm">
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
              {j.company ? ` · ${j.company}` : ""}
            </option>
          ))}
        </select>
        <Button className="mt-4" size="lg" loading={pending} onClick={begin}>
          <Sparkles aria-hidden /> Start my practice interview
        </Button>
        <p className="mt-2 text-xs text-ink-soft">5 questions an interviewer for this job would ask. Uses 2 AI uses: one for the questions, one for your feedback.</p>
        {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
      </div>
    );
  }

  // 3. Feedback.
  if (feedback) {
    const avg = feedback.answers.length ? feedback.answers.reduce((s, a) => s + a.score, 0) / feedback.answers.length : 0;
    return (
      <div className="space-y-4">
        <div className="rounded-3xl bg-brand-600 p-5 text-white">
          <p className="text-sm font-bold text-white/80">How it went</p>
          <p className="mt-1 text-3xl font-black">{avg.toFixed(1)} / 5</p>
          <p className="mt-2 text-sm text-white/90">{feedback.overall}</p>
        </div>
        <ol className="space-y-3">
          {session.questions.map((q, i) => {
            const f = feedback.answers[i];
            return (
              <li key={i} className="rounded-3xl bg-surface p-5 text-sm">
                <p className="font-black">
                  {i + 1}. {q.question}
                </p>
                {f ? (
                  <>
                    <p className="mt-1 font-black text-sun-ink" aria-label={`${f.score} out of 5`}>
                      {STARS(f.score)}
                    </p>
                    <p className="mt-2 text-ink-soft">
                      <strong className="text-ink">Your answer:</strong> {answers[i]?.trim() || "(no answer)"}
                    </p>
                    <p className="mt-2">
                      <strong>What worked:</strong> {f.good}
                    </p>
                    <p className="mt-1">
                      <strong>Make it better:</strong> {f.improve}
                    </p>
                    <div className="mt-3 rounded-2xl bg-brand-50 p-3">
                      <p className="text-xs font-black text-brand-700">A stronger answer, from your own experience</p>
                      <p className="mt-1">{f.stronger}</p>
                    </div>
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
        <Button variant="secondary" onClick={reset}>
          <RotateCcw aria-hidden /> Practise again
        </Button>
      </div>
    );
  }

  // 2. Answer, one question at a time.
  const q = session.questions[step]!;
  const last = step === session.questions.length - 1;
  return (
    <div className="rounded-3xl bg-surface p-5">
      <p className="text-xs font-black text-brand-700">
        Question {step + 1} of {session.questions.length}
      </p>
      <h2 className="mt-1 text-lg font-black leading-snug">{q.question}</h2>
      {q.tip ? <p className="mt-1 text-sm text-ink-soft">Tip: {q.tip}</p> : null}
      <label className="sr-only" htmlFor="coach-answer">
        Your answer
      </label>
      <textarea
        id="coach-answer"
        value={answers[step] ?? ""}
        onChange={(e) => setAnswers((a) => a.map((x, i) => (i === step ? e.target.value : x)))}
        rows={7}
        placeholder={dictation.supported ? "Type your answer, or press the microphone and say it out loud" : "Type your answer as you'd say it"}
        className="mt-3 w-full rounded-2xl border border-line bg-canvas p-3 text-sm focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {dictation.supported ? (
          <button
            type="button"
            onClick={dictation.toggle}
            aria-pressed={dictation.listening}
            className={cn("inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-black", dictation.listening ? "bg-danger-600 text-white" : "bg-brand-50 text-brand-700")}
          >
            {dictation.listening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
            {dictation.listening ? "Stop" : "Say it out loud"}
          </button>
        ) : null}
        <div className="ml-auto flex gap-2">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
          ) : null}
          {last ? (
            <Button loading={pending} onClick={finish}>
              Get my feedback
            </Button>
          ) : (
            <Button onClick={() => setStep((s) => s + 1)}>Next question</Button>
          )}
        </div>
      </div>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
    </div>
  );
}
