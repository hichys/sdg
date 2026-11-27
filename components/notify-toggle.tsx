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
  const [status, setStatus] = useState<Status>("unknown");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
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

  async function enable() {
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
      const keyResponse = await fetch("/api/push/vapid");
      if (!keyResponse.ok) throw new Error("key");
      const keyBody = (await keyResponse.json()) as { publicKey?: string };
      if (!keyBody.publicKey) throw new Error("key");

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
      setStatus("on");
    } catch (error) {
      setStatus("off");
      const detail = error instanceof Error ? error.message : "";
      setMessage(
        detail && detail !== "key"
          ? detail
          : "Couldn't turn on notifications in this browser.",
      );
    }
  }

  async function disable() {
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
      setMessage("Couldn't turn notifications off.");
    }
  }

  if (status === "unknown") return null;
  if (status === "unsupported") {
    return (
      <p className="mt-3 text-xs leading-5 text-muted">
        This browser can&apos;t show background rate alerts.
      </p>
    );
  }

  const on = status === "on";

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => void (on ? disable() : enable())}
        disabled={status === "working" || status === "blocked"}
        className="flex h-11 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold disabled:opacity-60"
      >
        {status === "working"
          ? "Working…"
          : status === "blocked"
            ? "Notifications blocked"
            : on
              ? "Notifications on"
              : "Notify me of rate changes"}
      </button>
      <p className="mt-2 text-xs leading-5 text-muted">
        {status === "blocked"
          ? "Allow notifications for this site in the browser settings, then reload."
          : "Each USD rate, the Binance SDG price, and each 1,000 SDG → LYD rate send their own alert when they rise or fall. The page can stay closed. Chrome or Edge must keep running, and this server must stay running. On iPhone, add the site to the Home Screen first."}
      </p>
      {message ? <p className="mt-1 text-xs text-danger">{message}</p> : null}
    </div>
  );
}
