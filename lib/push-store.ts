import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isServerlessHost } from "@/lib/runtime-env";

export type PushSubscriptionRecord = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export class PushStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushStoreError";
  }
}

const filePath = path.join(process.cwd(), "data", "subscriptions.json");

async function readAll(): Promise<PushSubscriptionRecord[]> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecord);
  } catch {
    return [];
  }
}

function isRecord(value: unknown): value is PushSubscriptionRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<PushSubscriptionRecord>;
  return (
    typeof record.endpoint === "string" &&
    record.endpoint.startsWith("https://") &&
    typeof record.keys?.p256dh === "string" &&
    typeof record.keys.auth === "string"
  );
}

async function writeAll(subscriptions: PushSubscriptionRecord[]): Promise<void> {
  if (isServerlessHost()) {
    throw new PushStoreError(
      "Push subscriptions cannot be stored on Vercel. Use browser rate alerts instead.",
    );
  }
  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(subscriptions), "utf8");
  } catch {
    throw new PushStoreError(
      "Could not save push subscriptions on this host. Use browser rate alerts instead.",
    );
  }
}

export async function listSubscriptions(): Promise<PushSubscriptionRecord[]> {
  if (isServerlessHost()) return [];
  return readAll();
}

export async function saveSubscription(subscription: PushSubscriptionRecord): Promise<void> {
  if (!isRecord(subscription)) return;
  const all = await readAll();
  const next = all.filter((item) => item.endpoint !== subscription.endpoint);
  next.push(subscription);
  await writeAll(next.slice(-50));
}

export async function removeSubscription(endpoint: string): Promise<void> {
  if (isServerlessHost()) return;
  const all = await readAll();
  await writeAll(all.filter((item) => item.endpoint !== endpoint));
}
