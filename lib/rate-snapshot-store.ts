import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RateSnapshot } from "@/lib/rate-changes";
import { getRedis, hasDurableStore, redisKeys } from "@/lib/redis";

const filePath = path.join(process.cwd(), "data", "last-rates.json");

export async function readRateSnapshot(): Promise<RateSnapshot | null> {
  const redis = getRedis();
  if (redis) {
    const parsed = await redis.get<RateSnapshot>(redisKeys.lastRates);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  }

  if (!hasDurableStore()) return null;
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as RateSnapshot;
  } catch {
    return null;
  }
}

export async function writeRateSnapshot(snapshot: RateSnapshot): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.set(redisKeys.lastRates, snapshot);
    return;
  }

  if (!hasDurableStore()) return;
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(snapshot), "utf8");
}
