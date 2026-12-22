"use client";

import { BellPlus, BellRing } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setFollow } from "@/server/companies/actions";

export function FollowButton({ name, following: initial }: { name: string; following: boolean }) {
  const [following, setFollowing] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant={following ? "secondary" : "primary"}
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await setFollow(name, !following);
            setMsg(r.message);
            if (r.ok) setFollowing(!following);
          })
        }
      >
        {following ? <BellRing aria-hidden /> : <BellPlus aria-hidden />} {following ? "Following" : `Follow ${name}`}
      </Button>
      {msg ? <p className="text-sm text-ink-soft" role="status">{msg}</p> : null}
    </div>
  );
}
