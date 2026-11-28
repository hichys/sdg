import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { sendNotification } from "web-push";
import { THOUSAND_SDG_MIN_DELTA } from "@/lib/alert-constants";
import { getAlertPrefs } from "@/lib/alert-prefs";
import { DEFAULT_CHANNEL } from "@/lib/channels";
import { loadRates } from "@/lib/load-rates";
import { showLocalNotification } from "@/lib/local-notify";
import { listSubscriptions, removeSubscription } from "@/lib/push-store";
import {
  applyRateAlerts,
  type RateAlert,
  type RatePoint,
  type RateSnapshot,
} from "@/lib/rate-changes";
import { isServerlessHost } from "@/lib/runtime-env";
import { configureWebPush } from "@/lib/vapid";

const snapshotPath = path.join(process.cwd(), "data", "last-rates.json");
const globalKey = "__lydSdgRateWatcher";

type WatcherGlobal = typeof globalThis & {
  [globalKey]?: boolean;
};

let checking = false;

async function readSnapshot(): Promise<RateSnapshot | null> {
  try {
    const parsed = JSON.parse(await readFile(snapshotPath, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as RateSnapshot;
  } catch {
    return null;
  }
}

async function writeSnapshot(snapshot: RateSnapshot): Promise<void> {
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await writeFile(snapshotPath, JSON.stringify(snapshot), "utf8");
}

/** Only the 1,000 SDG → LYD cross rates, with a ±0.01 alert threshold. */
function buildPoints(report: Awaited<ReturnType<typeof loadRates>>): RatePoint[] {
  return (report.scenarios ?? []).map((scenario) => ({
    id: `thousand-${scenario.id}`,
    label: scenario.title,
    rate: scenario.thousandSdgToLyd,
    title: "1,000 SDG rate",
    unit: "LYD",
    decimals: 3,
    minDelta: THOUSAND_SDG_MIN_DELTA,
  }));
}

async function deliverAlerts(alerts: RateAlert[]): Promise<void> {
  if (alerts.length === 0) return;

  const prefs = await getAlertPrefs();
  const combined: RateAlert = {
    title:
      alerts.length === 1
        ? alerts[0].title
        : "1,000 SDG rates moved",
    body: alerts.map((alert) => alert.body).join("\n"),
  };

  if (prefs.desktop) {
    try {
      await showLocalNotification(combined);
    } catch {
      // Desktop toast failed; still try Web Push below.
    }
  }

  if (!prefs.webPush) return;

  const subscriptions = await listSubscriptions();
  if (subscriptions.length === 0) return;

  await configureWebPush();
  const payload = JSON.stringify(combined);
  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(subscription, payload, { TTL: 60 * 60 });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await removeSubscription(subscription.endpoint);
        }
      }
    }),
  );
}

export async function checkRatesAndNotify(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    const report = await loadRates(DEFAULT_CHANNEL.id);
    const next = buildPoints(report);
    if (next.length === 0) return;

    const previous = await readSnapshot();
    const { alerts, baseline } = applyRateAlerts(previous, next);
    await writeSnapshot(baseline);
    await deliverAlerts(alerts);
  } finally {
    checking = false;
  }
}

/** Fire one desktop (and optional Web Push) alert so the user can verify setup. */
export async function sendTestAlert(): Promise<{ desktop: boolean; webPush: number }> {
  const prefs = await getAlertPrefs();
  const alert: RateAlert = {
    title: "LYD SDG test alert",
    body: "Desktop alerts are working. A 1,000 SDG move of 0.01+ will notify like this.",
  };

  let desktop = false;
  if (prefs.desktop) {
    await showLocalNotification(alert);
    desktop = true;
  }

  let webPush = 0;
  if (prefs.webPush) {
    const subscriptions = await listSubscriptions();
    if (subscriptions.length > 0) {
      await configureWebPush();
      const payload = JSON.stringify(alert);
      await Promise.all(
        subscriptions.map(async (subscription) => {
          try {
            await sendNotification(subscription, payload, { TTL: 60 });
            webPush += 1;
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await removeSubscription(subscription.endpoint);
            }
          }
        }),
      );
    }
  }

  return { desktop, webPush };
}

/** Poll while this Node process stays up. No-op on Vercel. */
export function ensureRateWatcher(): void {
  if (isServerlessHost()) return;
  const scope = globalThis as WatcherGlobal;
  if (scope[globalKey]) return;
  scope[globalKey] = true;

  const run = () => {
    void checkRatesAndNotify().catch(() => {
      // A failed check retries on the next minute. Don't crash the server.
    });
  };

  setTimeout(run, 5_000);
  setInterval(run, 60_000);
}
