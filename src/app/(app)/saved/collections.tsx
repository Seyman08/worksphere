"use client";

import Link from "next/link";
import { FolderPlus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import { createCollection, deleteCollection } from "@/server/pipeline-actions";

export function Collections({ collections, current, counts }: { collections: { id: string; name: string }[]; current: string | null; counts: Record<string, number> }) {
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const item = (href: string, label: string, active: boolean, count?: number) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("flex items-center justify-between rounded-lg px-3 py-1.5 text-sm", active ? "bg-brand-50 font-medium text-brand-700" : "text-ink-soft hover:bg-muted")}
    >
      <span className="truncate">{label}</span>
      {count !== undefined ? <span className="text-xs tabular-nums text-ink-faint">{count}</span> : null}
    </Link>
  );

  return (
    <nav aria-label="Collections" className="space-y-1">
      {item("/saved", "All saved", current === null, counts.all)}
      {item("/saved?collection=none", "Not in a collection", current === "none", counts.none)}
      <p className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-ink-faint">Collections</p>
      {collections.map((c) => (
        <div key={c.id} className="group flex items-center gap-1">
          <div className="min-w-0 flex-1">{item(`/saved?collection=${c.id}`, c.name, current === c.id, counts[c.id] ?? 0)}</div>
          <button
            type="button"
            aria-label={`Delete collection ${c.name}`}
            className="rounded p-1 text-ink-faint opacity-0 hover:text-danger-600 focus:opacity-100 group-hover:opacity-100"
            onClick={() => {
              if (!window.confirm(`Delete "${c.name}"? The opportunities in it stay saved.`)) return;
              start(async () => {
                const r = await deleteCollection(c.id);
                if (!r.ok) setError(r.error);
              });
            }}
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      ))}
      {adding ? (
        <form
          className="space-y-2 px-1 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await createCollection({ name, description: "" });
              if (r.ok) {
                setName("");
                setAdding(false);
                setError(null);
              } else setError(r.fieldErrors?.name?.[0] ?? r.error);
            });
          }}
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. UK marketing roles" aria-label="Collection name" maxLength={100} />
          <div className="flex gap-1">
            <Button type="submit" size="sm" loading={pending} disabled={!name.trim()}>
              Create
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => setAdding(true)}>
          <FolderPlus aria-hidden /> New collection
        </Button>
      )}
      {error ? <p className="px-3 text-xs text-danger-600">{error}</p> : null}
    </nav>
  );
}
