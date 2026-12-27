"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Mic, MicOff, PhoneOff, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

type Recogniser = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
type RecCtor = new () => Recogniser;

const SILENCE_MS = 1500;

function recogniserCtor(): RecCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** True where the browser can both listen and speak (Chrome, Edge, Safari). */
export function voiceModeSupported() {
  return typeof window !== "undefined" && Boolean(recogniserCtor()) && "speechSynthesis" in window;
}

/** A natural-sounding voice in the person's language, where the browser has one. */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const lang = (navigator.language || "en-GB").toLowerCase();
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const rank = (v: SpeechSynthesisVoice) =>
    (v.lang.toLowerCase() === lang ? 4 : 0) + (/natural|neural|online/i.test(v.name) ? 3 : 0) + (/google/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1);
  return [...en].sort((a, b) => rank(b) - rank(a))[0] ?? voices[0] ?? null;
}

type Phase = "starting" | "speaking" | "listening" | "thinking" | "paused" | "done";

/**
 * Voice mode, like talking to an assistant: the interviewer speaks, then it
 * listens; when you stop talking for a moment your answer goes by itself and
 * the interviewer replies. Tap the orb to interrupt or to say you're done.
 */
export function VoiceStage({
  title,
  opening,
  progress,
  done,
  error,
  onUtterance,
  onFinish,
  finishing,
  onTypeInstead,
}: {
  title: string;
  opening: string;
  progress: { question: number; of: number };
  done: boolean;
  error: string | null;
  /** Sends what was said; resolves to what the interviewer says back (null if it failed). */
  onUtterance: (text: string) => Promise<{ say: string; done: boolean } | null>;
  onFinish: () => void;
  finishing?: boolean;
  onTypeInstead: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("starting");
  const [interviewer, setInterviewer] = useState(opening);
  const [heard, setHeard] = useState("");
  const [level, setLevel] = useState(0);
  const [micProblem, setMicProblem] = useState<string | null>(null);

  const phaseRef = useRef<Phase>("starting");
  const rec = useRef<Recogniser | null>(null);
  const finalText = useRef("");
  const lastHeard = useRef(0);
  const silence = useRef<ReturnType<typeof setInterval> | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const raf = useRef<number | null>(null);
  const doneRef = useRef(done);
  const sendRef = useRef<(t: string) => void>(() => {});

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  useEffect(() => {
    doneRef.current = done;
  }, [done]);

  const stopListening = useCallback(() => {
    if (silence.current) clearInterval(silence.current);
    silence.current = null;
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onend = null;
      r.onresult = null;
      r.onerror = null;
      try {
        r.abort();
      } catch {
        // Already stopped.
      }
    }
  }, []);

  const listen = useCallback(() => {
    const Ctor = recogniserCtor();
    if (!Ctor || doneRef.current) return;
    stopListening();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    finalText.current = "";
    setHeard("");
    lastHeard.current = 0;
    go("listening");

    const startRec = () => {
      const r = new Ctor();
      r.lang = navigator.language || "en-GB";
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]!;
          if (res.isFinal) finalText.current = `${finalText.current} ${res[0].transcript}`.trim();
          else interim += res[0].transcript;
        }
        lastHeard.current = Date.now();
        setHeard(`${finalText.current} ${interim}`.trim());
      };
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          setMicProblem("Your microphone is blocked. Allow it in your browser (the icon next to the address), then tap the orb.");
          go("paused");
        } else if (e.error === "network" || e.error === "audio-capture") {
          setMicProblem("Your browser can't listen right now. Voice works best in Chrome or Edge. You can type instead.");
          go("paused");
        }
      };
      // Browsers stop listening after a while: carry on while it's still your turn.
      r.onend = () => {
        if (phaseRef.current === "listening" && rec.current === r) startRec();
      };
      rec.current = r;
      try {
        r.start();
      } catch {
        // Already started.
      }
    };
    startRec();

    // When you've stopped talking for a moment, your answer goes.
    silence.current = setInterval(() => {
      const said = (finalText.current || "").trim();
      if (phaseRef.current === "listening" && said && lastHeard.current && Date.now() - lastHeard.current > SILENCE_MS) sendRef.current(said);
    }, 250);
  }, [stopListening]);

  const speak = useCallback(
    (text: string, then: "listen" | "stop") => {
      setInterviewer(text);
      setHeard("");
      const s = window.speechSynthesis;
      s.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = pickVoice();
      u.rate = 1;
      const next = () => {
        if (phaseRef.current !== "speaking") return;
        if (then === "listen") listen();
        else go("done");
      };
      u.onend = next;
      u.onerror = next;
      go("speaking");
      s.speak(u);
    },
    [listen],
  );

  const send = useCallback(
    async (text: string) => {
      stopListening();
      go("thinking");
      setHeard(text);
      const reply = await onUtterance(text);
      if (reply === null) {
        // Something went wrong: let them say it again.
        listen();
        return;
      }
      if (reply.done) doneRef.current = true;
      speak(reply.say, reply.done ? "stop" : "listen");
    },
    [listen, onUtterance, speak, stopListening],
  );
  useEffect(() => {
    sendRef.current = (t) => void send(t);
  }, [send]);

  // A live meter of your voice, so the orb moves as you talk.
  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const ctx = new AudioContext();
        audio.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(s).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          const rms = Math.sqrt(sum / data.length);
          setLevel(phaseRef.current === "listening" ? Math.min(1, rms * 6) : 0);
          raf.current = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => setMicProblem("Your microphone is blocked. Allow it in your browser (the icon next to the address), then tap the orb."));
    return () => {
      cancelled = true;
      if (raf.current) cancelAnimationFrame(raf.current);
      stream.current?.getTracks().forEach((t) => t.stop());
      void audio.current?.close().catch(() => null);
    };
  }, []);

  // Start: the interviewer opens. Stop everything when leaving.
  useEffect(() => {
    const t = setTimeout(() => speak(opening, "listen"), 300);
    // Voices load late in some browsers: ask early so a good one is ready.
    window.speechSynthesis.getVoices();
    return () => {
      clearTimeout(t);
      stopListening();
      window.speechSynthesis.cancel();
    };
  }, [opening, speak, stopListening]);

  const tapOrb = () => {
    if (phase === "speaking") {
      // Interrupt, like you would a person.
      window.speechSynthesis.cancel();
      go("paused");
      listen();
    } else if (phase === "listening") {
      const said = finalText.current.trim() || heard.trim();
      if (said) void send(said);
    } else if (phase === "paused") {
      setMicProblem(null);
      listen();
    }
  };

  const pause = () => {
    if (phase === "listening") {
      stopListening();
      go("paused");
    } else if (phase === "paused") listen();
  };

  const scale = phase === "listening" ? 1 + level * 0.35 : 1;
  const hint =
    phase === "speaking"
      ? "Tap to interrupt"
      : phase === "listening"
        ? heard
          ? "Listening… pause when you're done, or tap"
          : "Your turn. Just talk."
        : phase === "thinking"
          ? "Thinking…"
          : phase === "paused"
            ? "Paused. Tap to talk"
            : phase === "done"
              ? "Interview finished"
              : "Starting…";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#060a1c] text-white" role="dialog" aria-modal="true" aria-label="Mock interview">
      <style>{`
        @keyframes vs-breathe { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
        @keyframes vs-ripple { 0% { transform: scale(1); opacity: .45; } 100% { transform: scale(1.6); opacity: 0; } }
        @keyframes vs-spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .vs-anim { animation: none !important; } }
      `}</style>

      <header className="flex items-center justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <p className="truncate text-sm font-black">{title}</p>
          <p className="text-xs font-bold text-white/60">{done ? "Interview finished" : `Question ${progress.question} of ${progress.of}`}</p>
        </div>
        <button type="button" onClick={onTypeInstead} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-bold text-white/70 hover:text-white">
          <Keyboard className="size-4" aria-hidden /> Type instead
        </button>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6">
        <button
          type="button"
          onClick={tapOrb}
          aria-label={hint}
          className="relative grid size-56 place-items-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-white/40 sm:size-64"
        >
          <span
            aria-hidden
            className="pointer-events-none absolute -inset-20 rounded-full transition-opacity duration-150"
            style={{ background: "radial-gradient(circle, rgba(91,134,255,.45) 0%, rgba(91,134,255,.12) 45%, transparent 70%)", opacity: 0.55 + level * 0.45 }}
          />
          {phase === "speaking" ? (
            <>
              <span className="vs-anim absolute inset-0 rounded-full bg-[#4f7cff]/40" style={{ animation: "vs-ripple 1.8s ease-out infinite" }} />
              <span className="vs-anim absolute inset-0 rounded-full bg-[#4f7cff]/30" style={{ animation: "vs-ripple 1.8s ease-out .9s infinite" }} />
            </>
          ) : null}
          {phase === "thinking" || phase === "starting" ? (
            <span
              className="vs-anim absolute -inset-3 rounded-full"
              style={{ background: "conic-gradient(from 0deg, transparent 0 70%, #8fb0ff 85%, transparent)", animation: "vs-spin 1.2s linear infinite" }}
            />
          ) : null}
          <span
            className={cn("vs-anim absolute inset-0 rounded-full transition-transform duration-100")}
            style={{
              background: "radial-gradient(circle at 35% 30%, #b9ccff 0%, #5b86ff 35%, #2f4fd6 65%, #1a237e 100%)",
              transform: `scale(${scale})`,
              animation: phase === "speaking" ? "vs-breathe 1.6s ease-in-out infinite" : undefined,
              opacity: phase === "paused" ? 0.55 : 1,
            }}
          />
          <span className="relative text-white/90">{phase === "paused" ? <MicOff className="size-9" aria-hidden /> : phase === "listening" ? <Mic className="size-9" aria-hidden /> : null}</span>
        </button>

        <div className="w-full max-w-xl text-center" aria-live="polite">
          <p className="text-xs font-black text-white/50">{hint}</p>
          <p className="mt-3 text-lg font-bold leading-relaxed sm:text-xl">{phase === "listening" || phase === "thinking" ? heard || interviewer : interviewer}</p>
          {phase === "listening" && heard ? <p className="mt-2 text-xs font-bold text-[#8fb0ff]">You</p> : null}
          {micProblem ? <p className="mx-auto mt-4 max-w-md rounded-2xl bg-white/10 px-4 py-3 text-sm">{micProblem}</p> : null}
          {error ? <p className="mx-auto mt-4 max-w-md rounded-2xl bg-[#7f1d1d]/60 px-4 py-3 text-sm">{error}</p> : null}
        </div>
      </main>

      <footer className="flex items-center justify-center gap-4 px-6 pb-8">
        {phase === "done" || done ? (
          <button
            type="button"
            onClick={onFinish}
            disabled={finishing}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-sm font-black text-[#1a237e] disabled:opacity-70"
          >
            <Sparkles className="size-4" aria-hidden /> {finishing ? "Writing your scorecard…" : "See my scorecard"}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={pause}
              disabled={phase !== "listening" && phase !== "paused"}
              aria-label={phase === "paused" ? "Unmute" : "Mute"}
              className="grid size-14 place-items-center rounded-full bg-white/10 text-white disabled:opacity-40"
            >
              {phase === "paused" ? <MicOff className="size-6" aria-hidden /> : <Mic className="size-6" aria-hidden />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopListening();
                window.speechSynthesis.cancel();
                go("done");
                onFinish();
              }}
              disabled={finishing}
              aria-label="End the interview and see my scorecard"
              className="grid size-14 place-items-center rounded-full bg-[#dc2626] text-white"
            >
              <PhoneOff className="size-6" aria-hidden />
            </button>
          </>
        )}
      </footer>
    </div>
  );
}
