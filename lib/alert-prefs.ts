import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isServerlessHost } from "@/lib/runtime-env";

export type AlertPrefs = {
  /** Show a Windows desktop toast when a tracked rate changes (local Node only). */
  desktop: boolean;
  /** Also send browser Web Push when a subscription exists (local Node only). */
  webPush: boolean;
};

export type AlertPrefsResponse = AlertPrefs & {
  serverless: boolean;
  /** Desktop toasts need a long-running local Node process. */
  desktopAvailable: boolean;
  persistent: boolean;
};

const filePath = path.join(process.cwd(), "data", "alert-prefs.json");

const defaults: AlertPrefs = {
  desktop: true,
  webPush: true,
};

export async function getAlertPrefs(): Promise<AlertPrefs> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<AlertPrefs>;
    return {
      desktop: parsed.desktop !== false,
      webPush: parsed.webPush !== false,
    };
  } catch {
    return { ...defaults };
  }
}

export async function getAlertPrefsResponse(): Promise<AlertPrefsResponse> {
  const serverless = isServerlessHost();
  const prefs = serverless ? { desktop: false, webPush: false } : await getAlertPrefs();
  return {
    ...prefs,
    serverless,
    desktopAvailable: !serverless,
    persistent: !serverless,
  };
}

export async function setAlertPrefs(prefs: AlertPrefs): Promise<AlertPrefsResponse> {
  const serverless = isServerlessHost();
  const next: AlertPrefs = {
    desktop: Boolean(prefs.desktop),
    webPush: Boolean(prefs.webPush),
  };

  if (serverless) {
    return {
      ...next,
      desktop: false,
      webPush: false,
      serverless: true,
      desktopAvailable: false,
      persistent: false,
    };
  }

  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(next), "utf8");
    return {
      ...next,
      serverless: false,
      desktopAvailable: true,
      persistent: true,
    };
  } catch {
    return {
      ...next,
      serverless: false,
      desktopAvailable: false,
      persistent: false,
    };
  }
}
