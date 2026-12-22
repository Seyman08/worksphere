"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearDraft, loadDraft, saveDraft } from "@/server/drafts/actions";

type Stored<T> = { data: T; at: number };
const LOCAL = (key: string) => `ws-draft:${key}`;

function readLocal<T>(key: string): Stored<T> | null {
  try {
    const raw = localStorage.getItem(LOCAL(key));
    return raw ? (JSON.parse(raw) as Stored<T>) : null;
  } catch {
    return null;
  }
}

/**
 * Saves a form as you type, so you can close the app and carry on later, even
 * on another device. Each change is kept on this device at once and saved to
 * your account a moment after you stop typing (and when you leave the page).
 * On open, the newest saved copy is put back into the form.
 *
 * `isEmpty` says when there's nothing worth keeping (an untouched form).
 * Call `discard()` after a successful submit.
 */
export function useDraft<T>(opts: {
  key: string;
  title: string;
  value: T;
  restore: (data: T) => void;
  isEmpty?: (value: T) => boolean;
  path?: string;
}) {
  const { key, title, value, restore, isEmpty } = opts;
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const ready = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ value, title });
  const discarded = useRef(false);
  const lastJson = useRef<string | null>(null);
  useEffect(() => {
    latest.current = { value, title };
  }, [value, title]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (discarded.current || !ready.current) return;
    const v = latest.current.value;
    if (isEmpty?.(v)) return;
    const path = opts.path ?? window.location.pathname + window.location.search;
    saveDraft({ key, path, title: latest.current.title.slice(0, 200) || "Unfinished form", data: v })
      .then((r) => r.ok && setSavedAt(Date.now()))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, opts.path]);

  // Put back the newest saved copy (this device or your account) once.
  useEffect(() => {
    let alive = true;
    const local = readLocal<T>(key);
    loadDraft(key)
      .catch(() => null)
      .then((server) => {
        if (!alive) return;
        const serverAt = server ? new Date(server.updatedAt).getTime() : 0;
        const best = local && local.at >= serverAt ? local : server ? { data: server.data as T, at: serverAt } : null;
        if (best && !(isEmpty?.(best.data) ?? false)) {
          restore(best.data);
          setRestoredAt(best.at);
        }
        ready.current = true;
        lastJson.current = JSON.stringify(best && !(isEmpty?.(best.data) ?? false) ? best.data : latest.current.value ?? null);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Keep each change on this device now; save to the account after a pause.
  // Only real changes count, and editing after a discard starts saving again.
  const json = JSON.stringify(value ?? null);
  useEffect(() => {
    if (!ready.current || json === lastJson.current) return;
    lastJson.current = json;
    discarded.current = false;
    if (isEmpty?.(value)) return;
    try {
      localStorage.setItem(LOCAL(key), JSON.stringify({ data: value, at: Date.now() } satisfies Stored<T>));
    } catch {
      /* storage full or blocked: the account copy still saves */
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json, key]);

  // Leaving the page or switching apps: save straight away.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && timer.current && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      if (timer.current) flush();
    };
  }, [flush]);

  const discard = useCallback(() => {
    discarded.current = true;
    lastJson.current = JSON.stringify(latest.current.value ?? null);
    if (timer.current) clearTimeout(timer.current);
    try {
      localStorage.removeItem(LOCAL(key));
    } catch {
      /* ignore */
    }
    clearDraft(key).catch(() => {});
  }, [key]);

  return { restoredAt, savedAt, discard };
}
