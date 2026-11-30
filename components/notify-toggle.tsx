"use client";

import { useEffect, useState } from "react";
import {
  evaluateClientAlerts,
  readClientAlertPrefs,
  showBrowserAlert,
  writeClientAlertPrefs,
  writeClientBaseline,
} from "@/lib/client-alerts";
import type { RatesResponse } from "@/lib/types";

type BrowserStatus = "unknown" | "off" | "on" | "blocked" | "unsupported" | "working";
type PushStatus = "unknown" | "off" | "on" | "blocked" | "unsupported" | "working" | "unavailable";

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
  const [browserStatus, setBrowserStatus] = useState<BrowserStatus>("unknown");
  const [pushStatus, setPushStatus] = useState<PushStatus>("unknown");
  const [desktop, setDesktop] = useState(false);
  const [desktopAvailable, setDesktopAvailable] = useState(false);
  const [pushAvailable, setPushAvailable] = useState(false);
  const [serverless, setServerless] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const local = readClientAlertPrefs();

      try {
        const prefsResponse = await fetch("/api/push/prefs");
        if (prefsResponse.ok) {
          const prefs = (await prefsResponse.json()) as {
            desktop?: boolean;
            desktopAvailable?: boolean;
            pushAvailable?: boolean;
            serverless?: boolean;
          };
          if (!cancelled) {
            setServerless(prefs.serverless === true);
            setDesktopAvailable(prefs.desktopAvailable === true);
            setPushAvailable(prefs.pushAvailable === true);
            setDesktop(prefs.desktopAvailable === true && prefs.desktop !== false);
          }
        }
      } catch {
        if (!cancelled) {
          setDesktopAvailable(false);
          setPushAvailable(false);
          setDesktop(false);
        }
      }

      if (!("Notification" in window)) {
        if (!cancelled) {
          setBrowserStatus("unsupported");
          setPushStatus("unsupported");
        }
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) {
          setBrowserStatus("blocked");
          setPushStatus("blocked");
        }
        return;
      }

      if (!cancelled) setBrowserStatus(local.browser ? "on" : "off");

      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (!cancelled) setPushStatus("unsupported");
        return;
      }

      const subscription = await currentSubscription();
      if (!cancelled) {
        setPushStatus(subscription ? "on" : "off");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function setDesktopEnabled(next: boolean) {
    if (!desktopAvailable) return;
    setDesktop(next);
    setMessage(null);
    try {
      const response = await fetch("/api/push/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ desktop: next }),
      });
      if (!response.ok) throw new Error("prefs");
      const body = (await response.json()) as {
        desktopAvailable?: boolean;
        desktop?: boolean;
        pushAvailable?: boolean;
      };
      setDesktopAvailable(body.desktopAvailable === true);
      setPushAvailable(body.pushAvailable === true);
      setDesktop(body.desktopAvailable === true && body.desktop !== false);
    } catch {
      setDesktop(!next);
      setMessage("Couldn't update desktop alerts.");
    }
  }

  async function enableBrowserAlerts() {
    setBrowserStatus("working");
    setMessage(null);
    try {
      if (!("Notification" in window)) {
        setBrowserStatus("unsupported");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setBrowserStatus(permission === "denied" ? "blocked" : "off");
        writeClientAlertPrefs({ browser: false });
        return;
      }

      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        await navigator.serviceWorker.ready;
      }

      writeClientBaseline({});
      const ratesResponse = await fetch("/api/rates", { cache: "no-store" });
      if (ratesResponse.ok) {
        const data = (await ratesResponse.json()) as RatesResponse;
        const { baseline } = evaluateClientAlerts(data);
        writeClientBaseline(baseline);
      }

      writeClientAlertPrefs({ browser: true });
      setBrowserStatus("on");
      setMessage("Tab alerts on. Keep this site open for in-browser checks.");
    } catch (error) {
      writeClientAlertPrefs({ browser: false });
      setBrowserStatus("off");
      setMessage(error instanceof Error ? error.message : "Couldn't enable browser alerts.");
    }
  }

  function disableBrowserAlerts() {
    writeClientAlertPrefs({ browser: false });
    setBrowserStatus("off");
    setMessage(null);
  }

  async function enableServerPush() {
    if (!pushAvailable) {
      setPushStatus("unavailable");
      setMessage("Add Upstash Redis and VAPID keys on Vercel first.");
      return;
    }

    setPushStatus("working");
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushStatus(permission === "denied" ? "blocked" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;

      const keyResponse = await fetch("/api/push/vapid");
      if (!keyResponse.ok) {
        throw new Error("Couldn't load VAPID keys. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.");
      }
      const keyBody = (await keyResponse.json()) as { publicKey?: string };
      if (!keyBody.publicKey) throw new Error("Couldn't load VAPID keys.");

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
      const savedBody = (await saved.json().catch(() => null)) as { error?: string } | null;
      if (!saved.ok) {
        throw new Error(savedBody?.error || "The server could not save this subscription.");
      }

      await fetch("/api/push/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webPush: true }),
      });

      setPushStatus("on");
      setMessage("Background push on. Cron can alert even when this tab is closed.");
    } catch (error) {
      setPushStatus("off");
      setMessage(error instanceof Error ? error.message : "Couldn't enable background push.");
    }
  }

  async function disableServerPush() {
    setPushStatus("working");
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
      setPushStatus("off");
    } catch {
      setPushStatus("on");
      setMessage("Couldn't turn background push off.");
    }
  }

  async function sendTest() {
    setTesting(true);
    setMessage(null);
    try {
      if (pushAvailable || desktopAvailable) {
        const response = await fetch("/api/push/test", { method: "POST" });
        const body = (await response.json().catch(() => null)) as {
          ok?: boolean;
          desktop?: boolean;
          webPush?: number;
          error?: string;
        } | null;
        if (response.ok && body?.ok && ((body.webPush ?? 0) > 0 || body.desktop)) {
          setMessage(
            body.desktop
              ? "Test sent. Check the Windows notification area."
              : "Test push sent. Check your browser notifications.",
          );
          return;
        }
      }

      if (!("Notification" in window)) {
        throw new Error("Notifications are not supported in this browser.");
      }
      if (Notification.permission !== "granted") {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          throw new Error("Allow notifications for this site, then try again.");
        }
      }
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
      }
      await showBrowserAlert({
        title: "LYD SDG test alert",
        body: "Browser alerts are working. A 1,000 SDG move of 0.01+ will notify like this.",
      });
      setMessage("Test sent. Check your browser or system notifications.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Test alert failed.");
    } finally {
      setTesting(false);
    }
  }

  if (browserStatus === "unknown" || pushStatus === "unknown") {
    return <p className="text-sm text-muted">Loading alert settings…</p>;
  }

  const browserOn = browserStatus === "on";
  const pushOn = pushStatus === "on";

  return (
    <div className="space-y-3">
      {pushAvailable ? (
        <button
          type="button"
          onClick={() => void (pushOn ? disableServerPush() : enableServerPush())}
          disabled={pushStatus === "working" || pushStatus === "blocked"}
          className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold disabled:opacity-60"
        >
          {pushStatus === "working"
            ? "Working…"
            : pushStatus === "blocked"
              ? "Background push blocked"
              : pushOn
                ? "Background push on"
                : "Turn on background push"}
        </button>
      ) : (
        <p className="rounded-2xl border border-dashed border-line bg-sunken px-4 py-3 text-xs leading-5 text-muted">
          Background push needs Upstash Redis + VAPID keys on Vercel. Until then, use tab
          alerts below.
        </p>
      )}

      {browserStatus === "unsupported" ? (
        <p className="text-xs leading-5 text-muted">
          This browser cannot show notifications.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void (browserOn ? disableBrowserAlerts() : enableBrowserAlerts())}
          disabled={browserStatus === "working" || browserStatus === "blocked"}
          className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold disabled:opacity-60"
        >
          {browserStatus === "working"
            ? "Working…"
            : browserStatus === "blocked"
              ? "Tab alerts blocked"
              : browserOn
                ? "Tab alerts on"
                : "Turn on tab alerts"}
        </button>
      )}

      {desktopAvailable ? (
        <button
          type="button"
          onClick={() => void setDesktopEnabled(!desktop)}
          className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold"
        >
          {desktop ? "Desktop toasts on" : "Desktop toasts off"}
        </button>
      ) : null}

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
          <span className="text-ink">Background push</span> uses Upstash Redis + Vercel
          Cron and can notify with the tab closed.
        </p>
        <p className="mt-3">
          <span className="text-ink">Tab alerts</span> poll while this site stays open.
        </p>
        {serverless ? null : (
          <p className="mt-3">
            <span className="text-ink">Desktop toasts</span> need local{" "}
            <code className="text-[11px] text-ink">npm run dev</code> /{" "}
            <code className="text-[11px] text-ink">npm start</code>.
          </p>
        )}
      </div>

      {message ? <p className="text-xs text-danger">{message}</p> : null}
    </div>
  );
}
