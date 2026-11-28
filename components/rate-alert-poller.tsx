"use client";

import { useEffect } from "react";
import {
  ALERT_POLL_MS,
  evaluateClientAlerts,
  readClientAlertPrefs,
  showBrowserAlert,
  writeClientBaseline,
} from "@/lib/client-alerts";
import type { RatesResponse } from "@/lib/types";

function isRatesResponse(value: unknown): value is RatesResponse {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<RatesResponse>;
  return Array.isArray(record.scenarios) || record.scenarios === null;
}

/**
 * While browser alerts are on, poll /api/rates in this tab and notify on
 * 1,000 SDG moves of 0.01+. Works on Vercel because no server disk is needed.
 */
export function RateAlertPoller() {
  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    async function tick() {
      if (cancelled) return;
      if (!readClientAlertPrefs().browser) return;
      if (!("Notification" in window) || Notification.permission !== "granted") return;

      try {
        const response = await fetch("/api/rates", { cache: "no-store" });
        if (!response.ok) return;
        const body: unknown = await response.json();
        if (!isRatesResponse(body)) return;

        const { alerts, baseline } = evaluateClientAlerts(body);
        writeClientBaseline(baseline);
        for (const alert of alerts) {
          await showBrowserAlert(alert);
        }
      } catch {
        // Next minute retries.
      }
    }

    void tick();
    timer = window.setInterval(() => {
      void tick();
    }, ALERT_POLL_MS);

    function onStorage(event: StorageEvent) {
      if (event.key === "lyd-sdg-client-alerts") {
        void tick();
      }
    }
    window.addEventListener("storage", onStorage);

    return () => {
      cancelled = true;
      if (timer != null) window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return null;
}
