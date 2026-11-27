"use client";

import { useEffect, useState } from "react";

type Status = "unknown" | "off" | "on" | "blocked" | "unsupported" | "working";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export function NotifyToggle() {
  const [desktop, setDesktop] = useState(true);
  const [status, setStatus] = useState<Status>("unknown");
  const [message, setMessage] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const prefsResponse = await fetch("/api/push/prefs");
        if (prefsResponse.ok) {
          const prefs = (await prefsResponse.json()) as { desktop?: boolean };
          if (!cancelled && typeof prefs.desktop === "boolean") {
            setDesktop(prefs.desktop);
          }
        }
      } catch {
        // Keep desktop default on.
      }

      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (!cancelled) setStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setStatus("blocked");
        return;
      }
      const subscription = await currentSubscription();
      if (!cancelled) setStatus(subscription ? "on" : "off");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function setDesktopEnabled(next: boolean) {
    setDesktop(next);
    setMessage(null);
    try {
      const response = await fetch("/api/push/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ desktop: next }),
      });
      if (!response.ok) throw new Error("prefs");
    } catch {
      setDesktop(!next);
      setMessage("Couldn't update desktop alerts.");
    }
  }

  async function enableWebPush() {
    setStatus("working");
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;

      const keyResponse = await fetch("/api/push/vapid");
      if (!keyResponse.ok) throw new Error("Couldn't load the push key.");
      const keyBody = (await keyResponse.json()) as { publicKey?: string };
      if (!keyBody.publicKey) throw new Error("Couldn't load the push key.");

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyBody.publicKey) as BufferSource,
        });
      }

      const saved = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });
      if (!saved.ok) throw new Error("The server could not save this notification.");
      await fetch("/api/push/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webPush: true }),
      });
      setStatus("on");
    } catch (error) {
      setStatus("off");
      const detail = error instanceof Error ? error.message : "";
      setMessage(detail || "Couldn't turn on browser push.");
    }
  }

  async function disableWebPush() {
    setStatus("working");
    setMessage(null);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setStatus("off");
    } catch {
      setStatus("on");
      setMessage("Couldn't turn browser push off.");
    }
  }

  async function sendTest() {
    setTesting(true);
    setMessage(null);
    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        desktop?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !body?.ok) {
        throw new Error(body?.error || "Test alert failed.");
      }
      setMessage(
        body.desktop
          ? "Test sent. Check the Windows notification area (bottom-right)."
          : "Desktop alerts are off. Turn them on, then try again.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Test alert failed.");
    } finally {
      setTesting(false);
    }
  }

  if (status === "unknown") {
    return <p className="text-sm text-muted">Loading alert settings…</p>;
  }

  const webOn = status === "on";

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => void setDesktopEnabled(!desktop)}
        className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold"
      >
        {desktop ? "Desktop alerts on" : "Desktop alerts off"}
      </button>

      {status === "unsupported" ? (
        <p className="text-xs leading-5 text-muted">
          Browser push is unavailable here. Desktop alerts still work while this
          server is running.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void (webOn ? disableWebPush() : enableWebPush())}
          disabled={status === "working" || status === "blocked"}
          className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold disabled:opacity-60"
        >
          {status === "working"
            ? "Working…"
            : status === "blocked"
              ? "Browser push blocked"
              : webOn
                ? "Browser push on"
                : "Also enable browser push"}
        </button>
      )}

      <button
        type="button"
        onClick={() => void sendTest()}
        disabled={testing}
        className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-sunken text-sm font-semibold disabled:opacity-60"
      >
        {testing ? "Sending test…" : "Send test alert"}
      </button>

      <div className="rounded-2xl border border-line bg-card px-4 py-4 text-sm leading-6 text-muted">
        <p>
          Alerts fire only when a <span className="text-ink">1,000 SDG → LYD</span>{" "}
          rate moves by <span className="text-ink">0.01 or more</span> (for example
          0.889 → 0.899 or 0.879).
        </p>
        <p className="mt-3">
          Desktop toasts come from this PC while{" "}
          <code className="text-[11px] text-ink">npm run dev</code> or{" "}
          <code className="text-[11px] text-ink">npm start</code> is running. Checks
          run about once a minute.
        </p>
      </div>

      {message ? <p className="text-xs text-danger">{message}</p> : null}
    </div>
  );
}
