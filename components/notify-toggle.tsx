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

export function NotifyToggle() {
  const [browserStatus, setBrowserStatus] = useState<BrowserStatus>("unknown");
  const [desktop, setDesktop] = useState(false);
  const [desktopAvailable, setDesktopAvailable] = useState(false);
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
            serverless?: boolean;
          };
          if (!cancelled) {
            setServerless(prefs.serverless === true);
            setDesktopAvailable(prefs.desktopAvailable === true);
            setDesktop(prefs.desktopAvailable === true && prefs.desktop !== false);
          }
        }
      } catch {
        if (!cancelled) {
          setDesktopAvailable(false);
          setDesktop(false);
        }
      }

      if (!("Notification" in window)) {
        if (!cancelled) setBrowserStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setBrowserStatus("blocked");
        return;
      }
      if (!cancelled) setBrowserStatus(local.browser ? "on" : "off");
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
      const body = (await response.json()) as { desktopAvailable?: boolean; desktop?: boolean };
      setDesktopAvailable(body.desktopAvailable === true);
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

      // Seed baseline so the current rate does not immediately notify.
      writeClientBaseline({});
      const ratesResponse = await fetch("/api/rates", { cache: "no-store" });
      if (ratesResponse.ok) {
        const data = (await ratesResponse.json()) as RatesResponse;
        const { baseline } = evaluateClientAlerts(data);
        writeClientBaseline(baseline);
      }

      writeClientAlertPrefs({ browser: true });
      setBrowserStatus("on");
      setMessage("Browser rate alerts on. Keep this site open in a tab or as an installed app.");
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

  async function sendTest() {
    setTesting(true);
    setMessage(null);
    try {
      if (desktopAvailable && desktop) {
        const response = await fetch("/api/push/test", { method: "POST" });
        const body = (await response.json().catch(() => null)) as {
          ok?: boolean;
          desktop?: boolean;
          error?: string;
        } | null;
        if (response.ok && body?.ok && body.desktop) {
          setMessage("Test sent. Check the Windows notification area (bottom-right).");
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

  if (browserStatus === "unknown") {
    return <p className="text-sm text-muted">Loading alert settings…</p>;
  }

  const browserOn = browserStatus === "on";

  return (
    <div className="space-y-3">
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
              ? "Browser alerts blocked"
              : browserOn
                ? "Browser rate alerts on"
                : "Turn on browser rate alerts"}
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
          <span className="text-ink">Browser rate alerts</span> work on Vercel. Keep
          this site open in a tab, or install it as an app. Checks run about once a
          minute in that browser.
        </p>
        {serverless ? (
          <p className="mt-3">
            Desktop toasts and server push need a local{" "}
            <code className="text-[11px] text-ink">npm run dev</code> /{" "}
            <code className="text-[11px] text-ink">npm start</code> process. Vercel
            functions sleep between requests, so they cannot keep watching rates.
          </p>
        ) : (
          <p className="mt-3">
            <span className="text-ink">Desktop toasts</span> need this PC&apos;s Node
            server running. They can notify even when the browser tab is closed.
          </p>
        )}
      </div>

      {message ? <p className="text-xs text-danger">{message}</p> : null}
    </div>
  );
}
