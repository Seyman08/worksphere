"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Input } from "@/components/ui/form-controls";
import { createExtensionToken, revokeExtensionToken } from "@/server/extension/actions";

export function CreateToken() {
  const [name, setName] = useState("Chrome on my laptop");
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (token)
    return (
      <div className="space-y-2">
        <Alert tone="success">Code created. Copy it now: for your security it won&apos;t be shown again.</Alert>
        <div className="flex flex-wrap items-center gap-2">
          <code className="break-all rounded-lg border border-line bg-muted px-3 py-2 text-xs">{token}</code>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(token);
              setCopied(true);
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="text-sm text-ink-soft">Paste it into the extension&apos;s <strong>Connection code</strong> box. Don&apos;t share it: anyone with it can save to your account.</p>
        <Button size="sm" variant="ghost" onClick={() => setToken(null)}>
          Done
        </Button>
      </div>
    );
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-48 flex-1 text-sm">
        <span className="text-ink-soft">Name this browser</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1" />
      </label>
      <Button
        size="sm"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await createExtensionToken(name);
            if (r.ok && r.data) {
              setToken(r.data.token);
              setError(null);
            } else if (!r.ok) setError(r.error);
          })
        }
      >
        <KeyRound aria-hidden /> Create connection code
      </Button>
      {error ? <p className="w-full text-sm text-danger-600">{error}</p> : null}
    </div>
  );
}

export function RevokeToken({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      onClick={() => {
        if (confirm("Disconnect this browser? Its code will stop working straight away.")) start(async () => void (await revokeExtensionToken(id)));
      }}
    >
      Disconnect
    </Button>
  );
}
