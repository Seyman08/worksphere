"use client";

import { FileUp, Loader2, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, Input, Label } from "@/components/ui/form-controls";
import { importCv, readCv } from "@/server/cv-import/actions";
import { DraftNote } from "@/components/ui/draft-note";
import { useDraft } from "@/lib/hooks/use-draft";
import type { CvProfile } from "@/server/cv-import/parse";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "");

export function CvImporter({ docs }: { docs: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [cv, setCv] = useState<CvProfile | null>(null);
  const [usedAi, setUsedAi] = useState(false);
  const [keepJobs, setKeepJobs] = useState<boolean[]>([]);
  const [keepEdu, setKeepEdu] = useState<boolean[]>([]);
  const [keepText, setKeepText] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [newSkill, setNewSkill] = useState("");
  const [done, setDone] = useState<string | null>(null);

  // The review screen is saved too, so you can finish checking it later.
  type Draft = { cv: CvProfile | null; usedAi: boolean; keepJobs: boolean[]; keepEdu: boolean[]; keepText: boolean; overwrite: boolean };
  const draft = useDraft<Draft>({
    key: "cv-import",
    title: "Checking the details from your CV",
    value: { cv, usedAi, keepJobs, keepEdu, keepText, overwrite },
    isEmpty: (d) => !d.cv,
    restore: (d) => {
      if (!d.cv) return;
      setCv(d.cv);
      setUsedAi(d.usedAi);
      setKeepJobs(d.keepJobs ?? d.cv.experiences.map(() => true));
      setKeepEdu(d.keepEdu ?? d.cv.educations.map(() => true));
      setKeepText(d.keepText ?? true);
      setOverwrite(d.overwrite ?? false);
    },
  });

  const read = (fd: FormData) =>
    start(async () => {
      setError(null);
      const r = await readCv(fd);
      if (!r.ok || !r.data) return setError(r.ok ? "Something went wrong." : r.message);
      setCv(r.data.profile);
      setUsedAi(r.data.usedAi);
      setKeepJobs(r.data.profile.experiences.map(() => true));
      setKeepEdu(r.data.profile.educations.map(() => true));
    });

  const save = () =>
    cv &&
    start(async () => {
      setError(null);
      const r = await importCv({
        headline: keepText ? cv.headline : null,
        summary: keepText ? cv.summary : null,
        preferred_titles: cv.preferred_titles,
        skills: cv.skills,
        experiences: cv.experiences.filter((_, i) => keepJobs[i]),
        educations: cv.educations.filter((_, i) => keepEdu[i]),
        years_experience: keepText ? cv.years_experience : null,
        overwrite,
      });
      if (!r.ok) return setError(r.message);
      draft.discard();
      setDone(r.message ?? "Saved.");
      router.refresh();
    });

  if (done)
    return (
      <Card>
        <CardContent className="space-y-3">
          <Alert tone="success">{done} Your best matches on Home now use these details.</Alert>
          <div className="flex flex-wrap gap-2">
            <Link href="/profile" className={buttonVariants()}>Check my profile</Link>
            <Link href="/overview" className={buttonVariants({ variant: "secondary" })}>See my matches</Link>
          </div>
        </CardContent>
      </Card>
    );

  if (!cv)
    return (
      <Card>
        <CardContent className="space-y-5">
          {error ? <Alert tone="error">{error}</Alert> : null}
          <form action={read} className="space-y-3">
            <Label htmlFor="cv-file">Upload your CV (PDF or Word, up to 4 MB)</Label>
            <input id="cv-file" name="file" type="file" required accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="block w-full min-w-0 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-extrabold file:text-brand-700" />
            <Button type="submit" loading={pending}>
              <FileUp aria-hidden /> Read my CV
            </Button>
          </form>
          {docs.length ? (
            <div className="space-y-2 border-t border-line pt-4">
              <p className="text-sm font-bold">Or use a CV you&apos;ve already uploaded</p>
              <div className="flex flex-wrap gap-2">
                {docs.map((d) => (
                  <form key={d.id} action={read}>
                    <input type="hidden" name="documentId" value={d.id} />
                    <Button type="submit" variant="secondary" size="sm" disabled={pending}>{d.name}</Button>
                  </form>
                ))}
              </div>
            </div>
          ) : null}
          {pending ? (
            <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Reading your CV…
            </p>
          ) : null}
        </CardContent>
      </Card>
    );

  const set = (patch: Partial<CvProfile>) => setCv({ ...cv, ...patch });
  return (
    <div className="space-y-5">
      <DraftNote restoredAt={draft.restoredAt} savedAt={draft.savedAt} />
      <Alert tone="info">
        {usedAi ? <Sparkles className="mr-1 inline size-4" aria-hidden /> : null}
        Here&apos;s what we found. Untick anything that&apos;s wrong, remove skills you don&apos;t want, then save. You can edit everything on your profile later.
      </Alert>
      {error ? <Alert tone="error">{error}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>About you</CardTitle>
          <CardDescription>Headline, summary and years of experience.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={keepText} onChange={(e) => setKeepText(e.target.checked)} /> Use these
          </label>
          <div className="space-y-1">
            <Label htmlFor="cv-headline">Headline</Label>
            <Input id="cv-headline" value={cv.headline ?? ""} onChange={(e) => set({ headline: e.target.value || null })} maxLength={200} />
          </div>
          {cv.summary ? <p className="text-sm text-ink-soft">{cv.summary}</p> : null}
          {cv.years_experience != null ? <p className="text-sm">About {cv.years_experience} years of experience</p> : null}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> Replace the headline and summary already on my profile
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Roles you&apos;re after</CardTitle>
          <CardDescription>These decide your best matches.</CardDescription>
        </CardHeader>
        <CardContent>
          <Chips items={cv.preferred_titles} onRemove={(i) => set({ preferred_titles: cv.preferred_titles.filter((_, j) => j !== i) })} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Skills ({cv.skills.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Chips items={cv.skills} onRemove={(i) => set({ skills: cv.skills.filter((_, j) => j !== i) })} />
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const s = newSkill.trim();
              if (s && !cv.skills.some((x) => x.toLowerCase() === s.toLowerCase())) set({ skills: [...cv.skills, s].slice(0, 40) });
              setNewSkill("");
            }}
          >
            <Input aria-label="Add a skill" placeholder="Add a skill" value={newSkill} onChange={(e) => setNewSkill(e.target.value)} maxLength={60} />
            <Button type="submit" variant="secondary">Add</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Work history</CardTitle>
          {!cv.experiences.length ? <CardDescription>We couldn&apos;t find jobs with dates. You can add them on your profile.</CardDescription> : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {cv.experiences.map((e, i) => (
            <label key={i} className="flex items-start gap-3 rounded-2xl bg-canvas p-3">
              <input type="checkbox" className="mt-1" checked={keepJobs[i] ?? false} onChange={(ev) => setKeepJobs(keepJobs.map((k, j) => (j === i ? ev.target.checked : k)))} />
              <span className="min-w-0">
                <span className="block font-extrabold">{e.job_title}</span>
                <span className="block text-sm text-ink-soft">
                  {e.organisation}
                  {e.location_text ? `, ${e.location_text}` : ""} · {when(e.start_date)} to {e.is_current ? "now" : when(e.end_date) || "?"}
                </span>
              </span>
            </label>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Education</CardTitle>
          {!cv.educations.length ? <CardDescription>We didn&apos;t find any. You can add it on your profile.</CardDescription> : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {cv.educations.map((e, i) => (
            <label key={i} className="flex items-start gap-3 rounded-2xl bg-canvas p-3">
              <input type="checkbox" className="mt-1" checked={keepEdu[i] ?? false} onChange={(ev) => setKeepEdu(keepEdu.map((k, j) => (j === i ? ev.target.checked : k)))} />
              <span className="min-w-0">
                <span className="block font-extrabold">{e.qualification}</span>
                <span className="block text-sm text-ink-soft">
                  {e.institution}
                  {e.completion_date ? ` · ${new Date(e.completion_date).getFullYear()}` : e.is_current ? " · ongoing" : ""}
                </span>
              </span>
            </label>
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button onClick={save} loading={pending}>Save to my profile</Button>
        <Button variant="secondary" onClick={() => { draft.discard(); setCv(null); }} disabled={pending}>Use a different CV</Button>
      </div>
    </div>
  );
}

function Chips({ items, onRemove }: { items: string[]; onRemove: (i: number) => void }) {
  if (!items.length) return <p className="text-sm text-ink-soft">None found.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((s, i) => (
        <li key={`${s}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1 text-sm font-bold text-brand-700">
          <span className="truncate">{s}</span>
          <button type="button" onClick={() => onRemove(i)} aria-label={`Remove ${s}`} className="rounded-full p-1 hover:bg-brand-100">
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
