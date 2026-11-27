import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { sendNotification } from "web-push";
import { DEFAULT_CHANNEL } from "@/lib/channels";
import { loadRates } from "@/lib/load-rates";
import { listSubscriptions, removeSubscription } from "@/lib/push-store";
import { rateAlerts, rateSnapshot, type RatePoint, type RateSnapshot } from "@/lib/rate-changes";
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

export async function checkRatesAndNotify(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    const report = await loadRates(DEFAULT_CHANNEL.id);
    const next: RatePoint[] = [
      ...report.channels.map((channel) => ({
        id: channel.id,
        label: channel.label,
        rate: channel.rate,
        title: "USD rate",
        unit: "LYD",
      })),
      {
        id: "sell",
        label: "Binance sell",
        rate: report.sell?.price ?? null,
        title: "SDG price",
        unit: "SDG",
      },
      ...(report.scenarios ?? []).map((scenario) => ({
        id: `thousand-${scenario.id}`,
        label: scenario.title,
        rate: scenario.thousandSdgToLyd,
        title: "1,000 SDG rate",
        unit: "LYD",
        decimals: 3,
      })),
    ];
    const previous = await readSnapshot();
    const snapshot = rateSnapshot(next);
    await writeSnapshot(snapshot);
    if (!previous) return;

    const alerts = rateAlerts(previous, next);
    if (alerts.length === 0) return;

    const subscriptions = await listSubscriptions();
    if (subscriptions.length === 0) return;

    await configureWebPush();
    for (const alert of alerts) {
      const payload = JSON.stringify(alert);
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
  } finally {
    checking = false;
  }
}

/** Poll while this Node process stays up. A closed browser tab can still be notified. */
export function ensureRateWatcher(): void {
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
