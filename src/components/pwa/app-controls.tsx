"use client";

import { BellOff, BellRing, Download, Send, Share } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/server/push/actions";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// The browser fires beforeinstallprompt once; keep it for whichever button asks.
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

function useInstallState() {
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const installed = useSyncExternalStore(
    subscribe,
    () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    () => false,
  );
  const ios = useSyncExternalStore(subscribe, () => /iphone|ipad|ipod/i.test(navigator.userAgent), () => false);
  return { canPrompt, installed, ios };
}

export function InstallApp() {
  const { canPrompt, installed, ios } = useInstallState();
  if (installed) return <p className="text-sm text-success-600">You&apos;re using the installed app.</p>;
  if (canPrompt)
    return (
      <Button
        size="sm"
        onClick={async () => {
          await deferred?.prompt();
          deferred = null;
          listeners.forEach((l) => l());
        }}
      >
        <Download aria-hidden /> Install Worksphere
      </Button>
    );
  if (ios)
    return (
      <p className="text-sm text-ink-soft">
        On iPhone or iPad: open this site in <strong>Safari</strong>, tap <Share className="inline size-4" aria-label="Share" /> <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
      </p>
    );
  return (
    <p className="text-sm text-ink-soft">
      On Android, open the browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On a computer, use the install icon in Chrome or Edge&apos;s address bar.
    </p>
  );
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<"loading" | "unsupported" | "needs-install" | "denied" | "off" | "on">("loading");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const { installed, ios } = useInstallState();

  const refresh = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState(ios && !installed ? "needs-install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    setState(sub ? "on" : "off");
  }, [ios, installed]);

  useEffect(() => {
    // Reading the browser's permission state has to happen after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  if (!publicKey) return <p className="text-sm text-ink-faint">Push notifications aren&apos;t switched on for this site yet.</p>;
  if (state === "loading") return null;
  if (state === "needs-install") return <p className="text-sm text-ink-soft">On iPhone, install the app first (see above), then open it from your Home Screen and turn notifications on there.</p>;
  if (state === "unsupported") return <p className="text-sm text-ink-soft">This browser doesn&apos;t support push notifications.</p>;
  if (state === "denied") return <p className="text-sm text-ink-soft">Notifications are blocked for this site. Allow them in your browser or phone settings, then come back.</p>;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {state === "off" ? (
          <Button
            size="sm"
            loading={pending}
            onClick={() =>
              start(async () => {
                try {
                  const permission = await Notification.requestPermission();
                  if (permission !== "granted") return void (await refresh());
                  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
                  await navigator.serviceWorker.ready;
                  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
                  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
                  const r = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys, userAgent: navigator.userAgent.slice(0, 300) });
                  setMsg(r.ok ? { ok: true, text: r.message ?? "On." } : { ok: false, text: r.error });
                  if (!r.ok) await sub.unsubscribe();
                } catch {
                  setMsg({ ok: false, text: "We couldn't turn on notifications on this device." });
                }
                await refresh();
              })
            }
          >
            <BellRing aria-hidden /> Turn on notifications
          </Button>
        ) : (
          <>
            <Button size="sm" variant="secondary" loading={pending} onClick={() => start(async () => { const r = await sendTestPush(); setMsg(r.ok ? { ok: true, text: r.message ?? "Sent." } : { ok: false, text: r.error }); })}>
              <Send aria-hidden /> Send a test
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const reg = await navigator.serviceWorker.getRegistration();
                  const sub = await reg?.pushManager.getSubscription();
                  if (sub) {
                    await removePushSubscription(sub.endpoint);
                    await sub.unsubscribe();
                  }
                  setMsg({ ok: true, text: "Notifications are off for this device." });
                  await refresh();
                })
              }
            >
              <BellOff aria-hidden /> Turn off on this device
            </Button>
          </>
        )}
      </div>
      {msg ? <p className={msg.ok ? "text-sm text-success-600" : "text-sm text-danger-600"}>{msg.text}</p> : null}
    </div>
  );
}

const DISMISS_KEY = "ws-install-dismissed";
function readDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/** A small, dismissible nudge on phones that can install the app. */
export function InstallBanner() {
  const { canPrompt, installed, ios } = useInstallState();
  const dismissedStored = useSyncExternalStore(subscribe, readDismissed, () => true);
  const [dismissed, setDismissed] = useState(false);
  if (installed || dismissed || dismissedStored || !(canPrompt || ios)) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/50 p-4 text-sm">
      <div className="min-w-0">
        <p className="font-medium">Get Worksphere on your home screen</p>
        <div className="mt-1">
          <InstallApp />
        </div>
      </div>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          try {
            localStorage.setItem(DISMISS_KEY, "1");
          } catch {
            /* private mode */
          }
          setDismissed(true);
        }}
      >
        Not now
      </Button>
    </div>
  );
}
