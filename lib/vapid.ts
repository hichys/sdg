import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { generateVAPIDKeys, setVapidDetails } from "web-push";
import { isServerlessHost } from "@/lib/runtime-env";

type VapidKeys = {
  publicKey: string;
  privateKey: string;
};

const SUBJECT = "mailto:lyd-sdg-rates@localhost";
const filePath = path.join(process.cwd(), "data", "vapid.json");

let cached: VapidKeys | null = null;

export async function getVapidKeys(): Promise<VapidKeys> {
  if (cached) return cached;

  const fromEnv = {
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };
  if (fromEnv.publicKey && fromEnv.privateKey) {
    cached = { publicKey: fromEnv.publicKey, privateKey: fromEnv.privateKey };
    return cached;
  }

  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<VapidKeys>;
    if (parsed.publicKey && parsed.privateKey) {
      cached = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
      return cached;
    }
  } catch {
    // First run creates the keys below when the filesystem allows it.
  }

  if (isServerlessHost()) {
    throw new Error(
      "VAPID keys are not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or use browser rate alerts.",
    );
  }

  const generated = generateVAPIDKeys();
  cached = { publicKey: generated.publicKey, privateKey: generated.privateKey };
  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(cached), "utf8");
  } catch {
    // In-memory keys still work for this process.
  }
  return cached;
}

export async function configureWebPush(): Promise<VapidKeys> {
  const keys = await getVapidKeys();
  setVapidDetails(SUBJECT, keys.publicKey, keys.privateKey);
  return keys;
}
