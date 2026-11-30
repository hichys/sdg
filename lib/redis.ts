import { Redis } from "@upstash/redis";

const KEYS = {
  subscriptions: "lyd-sdg:subscriptions",
  lastRates: "lyd-sdg:last-rates",
  alertPrefs: "lyd-sdg:alert-prefs",
  fulusCache: "lyd-sdg:fulus-cache",
} as const;

let cached: Redis | null | undefined;

/** Upstash REST client when env vars are set; otherwise null. */
export function getRedis(): Redis | null {
  if (cached !== undefined) return cached;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    cached = null;
    return cached;
  }

  cached = new Redis({ url, token });
  return cached;
}

export function hasRedis(): boolean {
  return getRedis() != null;
}

/** Durable store: Redis on Vercel, or local files when not serverless. */
export function hasDurableStore(): boolean {
  if (hasRedis()) return true;
  return !process.env.VERCEL;
}

export const redisKeys = KEYS;
