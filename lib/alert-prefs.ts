import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type AlertPrefs = {
  /** Show a Windows desktop toast when a tracked rate changes. */
  desktop: boolean;
  /** Also send browser Web Push when a subscription exists. */
  webPush: boolean;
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

export async function setAlertPrefs(prefs: AlertPrefs): Promise<AlertPrefs> {
  const next: AlertPrefs = {
    desktop: Boolean(prefs.desktop),
    webPush: Boolean(prefs.webPush),
  };
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(next), "utf8");
  return next;
}
