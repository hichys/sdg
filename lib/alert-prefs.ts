import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getRedis, hasDurableStore, redisKeys } from "@/lib/redis";
import { isServerlessHost } from "@/lib/runtime-env";

export type AlertPrefs = {
  /** Show a Windows desktop toast when a tracked rate changes (local Node only). */
  desktop: boolean;
  /** Send Web Push when a subscription exists (local or Upstash-backed Vercel). */
  webPush: boolean;
};

export type AlertPrefsResponse = AlertPrefs & {
  serverless: boolean;
  /** Desktop toasts need a long-running local Node process. */
  desktopAvailable: boolean;
  /** Subscriptions / baselines can be stored (Redis or local disk). */
  persistent: boolean;
  /** Server Web Push can be enabled. */
  pushAvailable: boolean;
};

const filePath = path.join(process.cwd(), "data", "alert-prefs.json");

const defaults: AlertPrefs = {
  desktop: true,
  webPush: true,
};

function normalize(parsed: Partial<AlertPrefs> | null | undefined): AlertPrefs {
  return {
    desktop: parsed?.desktop !== false,
    webPush: parsed?.webPush !== false,
  };
}

export async function getAlertPrefs(): Promise<AlertPrefs> {
  const redis = getRedis();
  if (redis) {
    const parsed = await redis.get<Partial<AlertPrefs>>(redisKeys.alertPrefs);
    return normalize(parsed ?? undefined);
  }

  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<AlertPrefs>;
    return normalize(parsed);
  } catch {
    return { ...defaults };
  }
}

export async function getAlertPrefsResponse(): Promise<AlertPrefsResponse> {
  const serverless = isServerlessHost();
  const persistent = hasDurableStore();
  const prefs = await getAlertPrefs();
  return {
    desktop: serverless ? false : prefs.desktop,
    webPush: persistent ? prefs.webPush : false,
    serverless,
    desktopAvailable: !serverless,
    persistent,
    pushAvailable: persistent,
  };
}

export async function setAlertPrefs(prefs: AlertPrefs): Promise<AlertPrefsResponse> {
  const serverless = isServerlessHost();
  const persistent = hasDurableStore();
  const next: AlertPrefs = {
    desktop: serverless ? false : Boolean(prefs.desktop),
    webPush: persistent ? Boolean(prefs.webPush) : false,
  };

  const redis = getRedis();
  if (redis) {
    await redis.set(redisKeys.alertPrefs, next);
  } else if (!serverless) {
    try {
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, JSON.stringify(next), "utf8");
    } catch {
      // Prefs stay in-memory for this response only.
    }
  }

  return {
    ...next,
    serverless,
    desktopAvailable: !serverless,
    persistent,
    pushAvailable: persistent,
  };
}
