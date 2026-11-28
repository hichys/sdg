import {
  ALERT_POLL_MS,
  CLIENT_ALERT_BASELINE_KEY,
  CLIENT_ALERT_PREFS_KEY,
  THOUSAND_SDG_MIN_DELTA,
} from "@/lib/alert-constants";
import { applyRateAlerts, type RateAlert, type RatePoint, type RateSnapshot } from "@/lib/rate-changes";
import type { RatesResponse } from "@/lib/types";

export type ClientAlertPrefs = {
  /** Browser notifications via local rate polling (works on Vercel). */
  browser: boolean;
};

export { ALERT_POLL_MS, THOUSAND_SDG_MIN_DELTA };

export function readClientAlertPrefs(): ClientAlertPrefs {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(CLIENT_ALERT_PREFS_KEY) ?? "{}",
    ) as Partial<ClientAlertPrefs>;
    return { browser: parsed.browser === true };
  } catch {
    return { browser: false };
  }
}

export function writeClientAlertPrefs(prefs: ClientAlertPrefs): void {
  localStorage.setItem(CLIENT_ALERT_PREFS_KEY, JSON.stringify(prefs));
}

export function readClientBaseline(): RateSnapshot | null {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(CLIENT_ALERT_BASELINE_KEY) ?? "null",
    ) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as RateSnapshot;
  } catch {
    return null;
  }
}

export function writeClientBaseline(baseline: RateSnapshot): void {
  localStorage.setItem(CLIENT_ALERT_BASELINE_KEY, JSON.stringify(baseline));
}

export function thousandPointsFromRates(data: RatesResponse): RatePoint[] {
  return (data.scenarios ?? []).map((scenario) => ({
    id: `thousand-${scenario.id}`,
    label: scenario.title,
    rate: scenario.thousandSdgToLyd,
    title: "1,000 SDG rate",
    unit: "LYD",
    decimals: 3,
    minDelta: THOUSAND_SDG_MIN_DELTA,
  }));
}

export function evaluateClientAlerts(data: RatesResponse): {
  alerts: RateAlert[];
  baseline: RateSnapshot;
} {
  const points = thousandPointsFromRates(data);
  return applyRateAlerts(readClientBaseline(), points);
}

export async function showBrowserAlert(alert: RateAlert): Promise<void> {
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (registration) {
      await registration.showNotification(alert.title, {
        body: alert.body,
        icon: "/icon.svg",
        data: { url: "/" },
      });
      return;
    }
  }

  new Notification(alert.title, {
    body: alert.body,
    icon: "/icon.svg",
  });
}
