"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { closePost, deletePost, publishPostFree, reviewPost, startPostCheckout, submitPost } from "@/server/hiring/actions";
import { Msg, useRun } from "./use-run";

export function SubmitForReview({ postId }: { postId: string }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      <Button loading={pending} onClick={() => run(() => submitPost(postId))}>Send for review</Button>
      <Msg msg={msg} />
    </div>
  );
}

export function PayToPublish({ postId, price, enabled }: { postId: string; price: string; enabled: boolean }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      <Button loading={pending} disabled={!enabled} onClick={() => run(() => startPostCheckout(postId))}>
        Pay {price} and publish
      </Button>
      {!enabled ? <p className="text-sm text-ink-soft">Payments aren&apos;t switched on for this site yet.</p> : null}
      <Msg msg={msg} />
    </div>
  );
}

export function ClosePost({ postId }: { postId: string }) {
  const [sure, setSure] = useState(false);
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      {sure ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Stop taking applications? This can&apos;t be undone.</span>
          <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => closePost(postId))}>Yes, close it</Button>
          <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep it open</Button>
        </div>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setSure(true)}>Close post</Button>
      )}
      <Msg msg={msg} />
    </div>
  );
}

export function DeleteDraft({ postId }: { postId: string }) {
  const [sure, setSure] = useState(false);
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      {sure ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Delete this draft for good?</span>
          <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => deletePost(postId))}>Delete</Button>
          <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Cancel</Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setSure(true)}>Delete draft</Button>
      )}
      <Msg msg={msg} />
    </div>
  );
}

/** Admin review: approve, or send back with a note; publish approved posts free. */
export function ReviewControls({ postId, status }: { postId: string; status: string }) {
  const [note, setNote] = useState("");
  const { msg, pending, run } = useRun();
  return (
    <div className="space-y-2">
      {status === "pending_review" ? (
        <>
          <textarea aria-label="Note for the employer" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="What needs to change (required to send back)" className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={pending} onClick={() => run(() => reviewPost(postId, true, note))}>Approve</Button>
            <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => reviewPost(postId, false, note))}>Send back</Button>
          </div>
        </>
      ) : null}
      {status === "approved" ? (
        <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => publishPostFree(postId))}>Publish free (admin)</Button>
      ) : null}
      <Msg msg={msg} />
    </div>
  );
}
