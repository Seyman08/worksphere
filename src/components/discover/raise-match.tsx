"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MatchBoost } from "@/lib/match-boost";
import { addSkillsToProfile } from "@/server/ai/actions";
import { addTargetRole } from "@/server/match-boost/actions";

/**
 * "Raise my match": tick the job's skills you really have and add the role,
 * and the score goes up. Nothing is added that you didn't tick.
 */
export function RaiseMatch({ boost }: { boost: MatchBoost }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const { score, best, missingSkills, roleToAdd, profileGaps, jobLimits } = boost;
  if (score === null || (!missingSkills.length && !roleToAdd && !profileGaps.length)) return null;

  const toggle = (s: string) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  const run = (fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setNote(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });

  return (
    <section aria-labelledby="raise-match" className="rounded-3xl bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="raise-match" className="flex items-center gap-2 font-black">
            <TrendingUp className="size-5 text-brand-600" aria-hidden /> Raise your match
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            You&apos;re at <strong className="text-ink">{score}%</strong>
            {best !== null && best > score ? (
              <>
                . You can reach <strong className="text-ink">{best}%</strong> if you have all of this.
              </>
            ) : (
              "."
            )}
          </p>
        </div>
      </div>

      {missingSkills.length ? (
        <div className="mt-4">
          <p className="text-sm font-bold">Skills this job asks for that aren&apos;t on your profile</p>
          <p className="text-xs text-ink-soft">Tick only the ones you really have. You may be asked about them in the interview.</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {missingSkills.map((s) => {
              const on = picked.includes(s);
              return (
                <li key={s}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(s)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold transition-colors ${on ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-canvas hover:border-brand-500"}`}
                  >
                    {on ? <Check className="size-3.5" aria-hidden /> : null}
                    {s}
                  </button>
                </li>
              );
            })}
          </ul>
          <Button
            className="mt-3"
            size="sm"
            loading={pending}
            disabled={!picked.length}
            onClick={() => run(() => addSkillsToProfile(picked), () => setPicked([]))}
          >
            {picked.length ? `Yes, I have ${picked.length === 1 ? "this" : `these ${picked.length}`}: add to my profile` : "Tick the skills you have"}
          </Button>
        </div>
      ) : null}

      {roleToAdd ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="text-sm font-bold">&quot;{roleToAdd}&quot; isn&apos;t one of your target roles</p>
          <Button className="mt-2" size="sm" variant="secondary" loading={pending} onClick={() => run(() => addTargetRole(roleToAdd))}>
            Add it as a role I want
          </Button>
        </div>
      ) : null}

      {profileGaps.length ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="text-sm font-bold">Your profile doesn&apos;t say</p>
          <ul className="mt-1 space-y-1 text-sm text-ink-soft">
            {profileGaps.map((g) => (
              <li key={g.key}>
                {g.label}: {g.detail}
              </li>
            ))}
          </ul>
          <Link href="/profile" className="mt-2 inline-block text-sm font-black text-brand-700 underline underline-offset-4">
            Fill these in on your profile
          </Link>
        </div>
      ) : null}

      {jobLimits.length ? (
        <p className="mt-4 border-t border-line pt-4 text-xs text-ink-soft">
          Some of the score depends on the job itself, not your CV: {jobLimits.map((j) => j.label.toLowerCase()).join(", ")}.
        </p>
      ) : null}

      {note ? (
        <p role="status" className={`mt-3 text-sm font-bold ${note.ok ? "text-success-600" : "text-danger-600"}`}>
          {note.text}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-ink-soft">Then press Tailor my CV: it uses everything on your profile, in this job&apos;s own words.</p>
    </section>
  );
}
