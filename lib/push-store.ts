import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getRedis, hasDurableStore, redisKeys } from "@/lib/redis";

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

async function readFileAll(): Promise<PushSubscriptionRecord[]> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecord);
  } catch {
    return [];
  }
}

async function writeFileAll(subscriptions: PushSubscriptionRecord[]): Promise<void> {
  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(subscriptions), "utf8");
  } catch {
    throw new PushStoreError(
      "Could not save push subscriptions. Configure Upstash Redis, or run locally.",
    );
  }
}

export async function listSubscriptions(): Promise<PushSubscriptionRecord[]> {
  const redis = getRedis();
  if (redis) {
    const parsed = await redis.get<PushSubscriptionRecord[]>(redisKeys.subscriptions);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecord);
  }
  if (!hasDurableStore()) return [];
  return readFileAll();
}

export async function saveSubscription(subscription: PushSubscriptionRecord): Promise<void> {
  if (!isRecord(subscription)) return;
  if (!hasDurableStore()) {
    throw new PushStoreError(
      "Push storage is not configured. Add Upstash Redis env vars on Vercel.",
    );
  }

  const all = await listSubscriptions();
  const next = all.filter((item) => item.endpoint !== subscription.endpoint);
  next.push(subscription);
  const trimmed = next.slice(-50);

  const redis = getRedis();
  if (redis) {
    await redis.set(redisKeys.subscriptions, trimmed);
    return;
  }
  await writeFileAll(trimmed);
}

export async function removeSubscription(endpoint: string): Promise<void> {
  if (!hasDurableStore()) return;
  const next = (await listSubscriptions()).filter((item) => item.endpoint !== endpoint);
  const redis = getRedis();
  if (redis) {
    await redis.set(redisKeys.subscriptions, next);
    return;
  }
  await writeFileAll(next);
}
