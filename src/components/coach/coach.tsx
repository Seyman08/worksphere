"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Mic, MicOff, RotateCcw, Send, Sparkles, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import type { PracticeFeedback } from "@/server/ai/generators";
import { finishPractice, interviewTurn, startPractice } from "@/server/coach/actions";
import { VoiceStage, voiceModeSupported } from "./voice-stage";

type Job = { id: string; title: string; company: string | null };
type Line = { role: "interviewer" | "candidate"; text: string };

type Recogniser = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

const VOICE_KEY = "coach-voice";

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
    return () => {
      clearTimeout(t);
      rec.current?.stop();
    };
  }, []);
  const stop = useCallback(() => rec.current?.stop(), []);
  const begin = useCallback(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor || rec.current) return;
    const r = new Ctor();
    r.lang = navigator.language || "en-GB";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) text += e.results[i]![0].transcript;
      if (text) onText(text.trim());
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    r.onerror = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
    }
  }, [onText]);
  return { listening, supported, begin, stop };
}

/** The interviewer's voice: the browser's own text to speech (free, nothing leaves the device). */
function useVoice() {
  const [on, setOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setSupported("speechSynthesis" in window);
      try {
        if (localStorage.getItem(VOICE_KEY) === "off") setOn(false);
      } catch {
        // Storage can be blocked; the voice just stays on.
      }
    }, 0);
    return () => {
      clearTimeout(t);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);
  const toggle = () => {
    setOn((v) => {
      const next = !v;
      try {
        localStorage.setItem(VOICE_KEY, next ? "on" : "off");
      } catch {
        // Not saved; fine.
      }
      if (!next && "speechSynthesis" in window) window.speechSynthesis.cancel();
      return next;
    });
  };
  /** Speaks the text; calls `after` when finished (straight away if the voice is off). */
  const say = (text: string, after?: () => void) => {
    if (!on || !supported) {
      after?.();
      return;
    }
    const s = window.speechSynthesis;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const lang = navigator.language || "en-GB";
    const voices = s.getVoices();
    u.voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith("en")) ?? null;
    u.rate = 1;
    u.onstart = () => setSpeaking(true);
    u.onend = () => {
      setSpeaking(false);
      after?.();
    };
    u.onerror = () => {
      setSpeaking(false);
      after?.();
    };
    s.speak(u);
  };
  const hush = () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  };
  return { on, supported, speaking, toggle, say, hush };
}

const STARS = (n: number) => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);

export function Coach({ jobs, initial }: { jobs: Job[]; initial: string | null }) {
  const [job, setJob] = useState(initial && jobs.some((j) => j.id === initial) ? initial : (jobs[0]?.id ?? ""));
  const [session, setSession] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [progress, setProgress] = useState({ question: 1, of: 5 });
  const [done, setDone] = useState(false);
  const [result, setResult] = useState<{ feedback: PracticeFeedback; qa: { question: string; answer: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Typed mode: start listening when the interviewer finishes.
  const handsFree = true;
  const [typeMode, setTypeMode] = useState(false);
  const [canTalk, setCanTalk] = useState(false);
  const [opening, setOpening] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setCanTalk(voiceModeSupported()), 0);
    return () => clearTimeout(t);
  }, []);
  const talking = canTalk && !typeMode;
  const voice = useVoice();
  const addText = useCallback((t: string) => setDraft((d) => `${d}${d && !d.endsWith(" ") ? " " : ""}${t}`), []);
  const dictation = useDictation(addText);
  const bottom = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines.length]);

  // After the interviewer speaks, listen for the answer (hands-free).
  const ask = (text: string) => voice.say(text, () => (handsFree && dictation.supported ? dictation.begin() : undefined));

  const begin = () =>
    start(async () => {
      setError(null);
      setResult(null);
      setDone(false);
      const r = await startPractice(job);
      if (!r.ok) return setError(r.error);
      setSession(r.data!.id);
      setLines([{ role: "interviewer", text: r.data!.opening }]);
      setProgress({ question: 1, of: r.data!.questions.length });
      setDraft("");
      setOpening(r.data!.opening);
      if (!talking) ask(r.data!.opening);
    });

  const send = () =>
    start(async () => {
      if (!session || !draft.trim()) return;
      setError(null);
      dictation.stop();
      voice.hush();
      const answer = draft.trim();
      setLines((l) => [...l, { role: "candidate", text: answer }]);
      setDraft("");
      const r = await interviewTurn(session, answer);
      if (!r.ok) {
        setLines((l) => l.slice(0, -1));
        setDraft(answer);
        return setError(r.error);
      }
      setLines((l) => [...l, { role: "interviewer", text: r.data!.say }]);
      setProgress({ question: r.data!.question, of: r.data!.of });
      if (r.data!.done) {
        setDone(true);
        voice.say(r.data!.say);
      } else ask(r.data!.say);
    });

  /** Voice mode: one spoken answer in, the interviewer's reply out. */
  const utter = async (answer: string): Promise<{ say: string; done: boolean } | null> => {
    if (!session) return null;
    setError(null);
    setLines((l) => [...l, { role: "candidate", text: answer }]);
    const r = await interviewTurn(session, answer);
    if (!r.ok) {
      setLines((l) => l.slice(0, -1));
      setError(r.error);
      return null;
    }
    setLines((l) => [...l, { role: "interviewer", text: r.data!.say }]);
    setProgress({ question: r.data!.question, of: r.data!.of });
    if (r.data!.done) setDone(true);
    return { say: r.data!.say, done: r.data!.done };
  };

  const finish = () =>
    start(async () => {
      if (!session) return;
      // Hung up before answering anything: nothing to score, just leave.
      if (!lines.some((l) => l.role === "candidate")) return reset();
      setError(null);
      dictation.stop();
      voice.hush();
      const r = await finishPractice(session);
      if (!r.ok) return setError(r.error);
      setResult(r.data!);
    });

  const reset = () => {
    dictation.stop();
    voice.hush();
    setSession(null);
    setResult(null);
    setLines([]);
    setDraft("");
    setDone(false);
  };

  if (!jobs.length) {
    return (
      <div className="rounded-3xl bg-surface p-5 text-sm">
        <p className="font-black">Track a job first</p>
        <p className="mt-1 text-ink-soft">The interview is built for a specific job. Save a job from Discover or your Apply Pack, then come back.</p>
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
        {canTalk ? (
          <p className="mt-4 text-sm text-ink-soft">
            It&apos;s a voice conversation: the interviewer talks, you answer out loud, and when you pause it replies. You can interrupt, ask it to
            repeat a question, or correct yourself, like with a real person.
          </p>
        ) : (
          <p className="mt-4 text-sm text-ink-soft">This browser can&apos;t do voice, so you&apos;ll type your answers. For a spoken interview, use Chrome or Edge.</p>
        )}
        <Button className="mt-4" size="lg" loading={pending} onClick={begin}>
          <Sparkles aria-hidden /> {canTalk ? "Start my voice interview" : "Start my mock interview"}
        </Button>
        <p className="mt-2 text-xs text-ink-soft">
          An AI interviewer asks the questions this employer would ask, reacts to what you say and follows up like a real interviewer. Then you
          get a scorecard. Uses 2 AI uses.
        </p>
        {error ? (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        ) : null}
      </div>
    );
  }

  // 3. Feedback.
  if (result) {
    const { feedback, qa } = result;
    const avg = feedback.answers.length ? feedback.answers.reduce((s, a) => s + a.score, 0) / feedback.answers.length : 0;
    return (
      <div className="space-y-4">
        <div className="rounded-3xl bg-brand-600 p-5 text-white">
          <p className="text-sm font-bold text-white/80">How it went</p>
          <p className="mt-1 text-3xl font-black">{avg.toFixed(1)} / 5</p>
          <p className="mt-2 text-sm text-white/90">{feedback.overall}</p>
        </div>
        <ol className="space-y-3">
          {qa.map((x, i) => {
            const f = feedback.answers[i];
            return (
              <li key={i} className="rounded-3xl bg-surface p-5 text-sm">
                <p className="font-black">
                  {i + 1}. {x.question}
                </p>
                {f ? (
                  <>
                    <p className="mt-1 font-black text-sun-ink" aria-label={`${f.score} out of 5`}>
                      {STARS(f.score)}
                    </p>
                    <p className="mt-2 text-ink-soft">
                      <strong className="text-ink">You said:</strong> {x.answer}
                    </p>
                    <p className="mt-2">
                      <strong>What worked:</strong> {f.good}
                    </p>
                    <p className="mt-1">
                      <strong>Make it better:</strong> {f.improve}
                    </p>
                    <div className="mt-3 rounded-2xl bg-brand-50 p-3 dark:bg-brand-900/30">
                      <p className="text-xs font-black text-brand-700 dark:text-brand-300">A stronger answer, from your own experience</p>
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

  // 2. The interview: by voice, or typed.
  if (talking) {
    const j = jobs.find((x) => x.id === job);
    return (
      <VoiceStage
        title={j ? `${j.title}${j.company ? ` · ${j.company}` : ""}` : "Mock interview"}
        opening={opening}
        progress={progress}
        done={done}
        error={error}
        onUtterance={utter}
        onFinish={finish}
        finishing={pending}
        onTypeInstead={() => setTypeMode(true)}
      />
    );
  }
  const answered = lines.some((l) => l.role === "candidate");
  return (
    <div className="rounded-3xl bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-black text-brand-700 dark:text-brand-300">{done ? "Interview finished" : `Question ${progress.question} of ${progress.of}`}</p>
        {voice.supported ? (
          <button
            type="button"
            onClick={voice.toggle}
            aria-pressed={voice.on}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-ink-soft hover:text-ink"
          >
            {voice.on ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
            {voice.on ? "Voice on" : "Voice off"}
          </button>
        ) : null}
      </div>

      <ol className="mt-3 max-h-[55dvh] space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {lines.map((l, i) => (
          <li key={i} className={cn("flex", l.role === "candidate" ? "justify-end" : "justify-start")}>
            <p
              className={cn(
                "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                l.role === "candidate" ? "bg-brand-600 text-white" : "bg-canvas text-ink",
              )}
            >
              <span className="sr-only">{l.role === "candidate" ? "You: " : "Interviewer: "}</span>
              {l.text}
            </p>
          </li>
        ))}
        {pending && !done ? (
          <li className="flex justify-start">
            <p className="rounded-2xl bg-canvas px-4 py-2.5 text-sm text-ink-soft">The interviewer is thinking…</p>
          </li>
        ) : null}
        <div ref={bottom} />
      </ol>

      {done ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="lg" loading={pending} onClick={finish}>
            <Sparkles aria-hidden /> See my scorecard
          </Button>
          <Button variant="ghost" onClick={reset}>
            Start over
          </Button>
        </div>
      ) : (
        <>
          <label className="sr-only" htmlFor="coach-answer">
            Your answer
          </label>
          <textarea
            id="coach-answer"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            placeholder={dictation.supported ? "Answer out loud with the microphone, or type here" : "Type your answer as you'd say it"}
            className="mt-4 w-full rounded-2xl border border-line bg-canvas p-3 text-sm focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-200"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {dictation.supported ? (
              <button
                type="button"
                onClick={() => (dictation.listening ? dictation.stop() : (voice.hush(), dictation.begin()))}
                aria-pressed={dictation.listening}
                className={cn(
                  "inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-black",
                  dictation.listening ? "bg-danger-600 text-white" : "bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300",
                )}
              >
                {dictation.listening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
                {dictation.listening ? "Listening… tap to pause" : "Answer out loud"}
              </button>
            ) : null}
            {voice.speaking ? (
              <button type="button" onClick={voice.hush} className="inline-flex h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-ink-soft">
                <Square className="size-3.5" aria-hidden /> Skip speaking
              </button>
            ) : null}
            <div className="ml-auto flex gap-2">
              {answered ? (
                <Button variant="ghost" disabled={pending} onClick={finish}>
                  End and get scorecard
                </Button>
              ) : null}
              <Button loading={pending} disabled={!draft.trim()} onClick={send}>
                <Send aria-hidden /> Send answer
              </Button>
            </div>
          </div>
        </>
      )}
      {error ? (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      ) : null}
    </div>
  );
}
