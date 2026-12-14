"use client";

import { Camera } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { removePhoto, uploadPhoto } from "./actions";

export function PhotoUploader({ photoUrl, name }: { photoUrl: string | null; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > 2 * 1024 * 1024) return setError("That image is over 2 MB. Please choose a smaller one.");
    const data = new FormData();
    data.set("photo", file);
    startTransition(async () => {
      const r = await uploadPhoto(data);
      if (!r.ok) setError(r.error);
      if (input.current) input.current.value = "";
    });
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-full bg-brand-100" aria-busy={pending}>
        {photoUrl ? (
          // Signed, short-lived URL from private storage; next/image would need the host allow-listed.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="Your profile photo" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-xl font-semibold text-brand-700">{initials || "?"}</span>
        )}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            id="photo-input"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <Button type="button" variant="secondary" size="sm" loading={pending} onClick={() => input.current?.click()}>
            <Camera aria-hidden /> {photoUrl ? "Change photo" : "Upload photo"}
          </Button>
          {photoUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await removePhoto();
                  if (!r.ok) setError(r.error);
                })
              }
            >
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-ink-faint">PNG, JPG or WebP, up to 2 MB. Only you can see it unless you share a profile.</p>
        {error ? (
          <p className="text-sm text-danger-600" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
