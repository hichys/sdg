import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { COMMISSION_FACTOR } from "@/lib/calc";
import { getRedis, hasDurableStore, redisKeys } from "@/lib/redis";
import { SourceError } from "@/lib/sources";
import { tripoliDateKey, tripoliLabel } from "@/lib/time";
import type { UsdQuote } from "@/lib/types";

const FULUS_URL = "https://fulus.ly/api/v1/rates/current";
const cachePath = path.join(process.cwd(), "data", "fulus-cache.json");

export type FulusCache = {
  currency: string;
  rate: number;
  timestamp: string;
  fetchedAt: string;
  source?: "api" | "webhook";
};

type FulusResponse = {
  data?: {
    currency?: string;
    rate?: number | string;
    timestamp?: string;
  };
  error?: string;
  message?: string;
};

function token(): string | null {
  const value = process.env.FULUS_API_TOKEN?.trim();
  return value || null;
}

function isCacheEntry(value: unknown): value is FulusCache {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as FulusCache;
  return (
    typeof entry.rate === "number" &&
    entry.rate > 0 &&
    typeof entry.timestamp === "string" &&
    typeof entry.fetchedAt === "string"
  );
}

/** Free tier resets at midnight UTC — reuse cache until then (min 1h). */
function cacheFresh(fetchedAtIso: string, now = new Date()): boolean {
  const fetchedAt = new Date(fetchedAtIso);
  if (!Number.isFinite(fetchedAt.getTime())) return false;
  const nextUtcMidnight = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      0,
      0,
    ),
  );
  if (fetchedAt >= nextUtcMidnight) return false;
  if (fetchedAt.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)) {
    return true;
  }
  return now.getTime() - fetchedAt.getTime() < 60 * 60 * 1000;
}

export async function readFulusCache(): Promise<FulusCache | null> {
  const redis = getRedis();
  if (redis) {
    const parsed = await redis.get<FulusCache>(redisKeys.fulusCache);
    return isCacheEntry(parsed) ? parsed : null;
  }

  if (!hasDurableStore()) return null;
  try {
    const parsed = JSON.parse(await readFile(cachePath, "utf8")) as unknown;
    return isCacheEntry(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeFulusCache(entry: FulusCache): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.set(redisKeys.fulusCache, entry);
    return;
  }

  if (!hasDurableStore()) return;
  await mkdir(path.dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(entry, null, 2), "utf8");
}

function toQuote(entry: FulusCache, now = new Date()): UsdQuote {
  const posted = new Date(entry.timestamp);
  return {
    rate: entry.rate,
    withCommission: entry.rate * COMMISSION_FACTOR,
    postedAt: entry.timestamp,
    postedAtLabel: tripoliLabel(posted),
    updatedToday: tripoliDateKey(posted) === tripoliDateKey(now),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function pickRateFields(
  record: Record<string, unknown> | null,
): { currency: string; rate: number; timestamp: string } | null {
  if (!record) return null;
  const rate = Number(record.rate ?? record.price ?? record.value);
  const currency = String(
    record.currency ?? record.code ?? record.symbol ?? "",
  )
    .trim()
    .toUpperCase();
  const timestamp = String(
    record.timestamp ?? record.updated_at ?? record.updatedAt ?? "",
  ).trim();
  if (!Number.isFinite(rate) || rate <= 0 || !currency) return null;
  return {
    currency,
    rate,
    timestamp: timestamp || new Date().toISOString(),
  };
}

/** Fulus docs don't publish webhook schema; Test often sends `{ event: "ping" }`. */
export function fulusWebhookEventName(body: unknown): string {
  const root = asRecord(body);
  if (!root) return "";
  return String(root.event ?? root.type ?? root.name ?? root.action ?? "")
    .trim()
    .toLowerCase();
}

export function isFulusWebhookPing(body: unknown): boolean {
  const event = fulusWebhookEventName(body);
  if (!event) return false;
  return (
    event === "ping" ||
    event === "test" ||
    event === "webhook.test" ||
    event === "test.ping" ||
    event.endsWith(".ping") ||
    event.includes("test")
  );
}

/**
 * Accept common Fulus webhook shapes (docs don't publish a fixed schema).
 * Returns USD entries only — other currencies are ignored by this app.
 */
export function parseFulusWebhookPayload(body: unknown): FulusCache | null {
  const nowIso = new Date().toISOString();
  const root = asRecord(body);
  const candidates: unknown[] = [];

  const pushCandidate = (value: unknown) => {
    if (value == null) return;
    candidates.push(value);
    const record = asRecord(value);
    if (!record) return;
    candidates.push(
      record.data,
      record.payload,
      record.rate,
      record.attributes,
      record.rates,
    );
    if (Array.isArray(record.data)) candidates.push(...record.data);
    if (Array.isArray(record.rates)) candidates.push(...record.rates);

    // e.g. { rates: { USD: 11.27 } } or { USD: { rate: 11.27 } }
    const ratesObj = asRecord(record.rates);
    if (ratesObj?.USD != null) {
      if (typeof ratesObj.USD === "number" || typeof ratesObj.USD === "string") {
        candidates.push({
          currency: "USD",
          rate: ratesObj.USD,
          timestamp: record.timestamp,
        });
      } else {
        candidates.push({ currency: "USD", ...asRecord(ratesObj.USD) });
      }
    }
    if (record.USD != null) {
      if (typeof record.USD === "number" || typeof record.USD === "string") {
        candidates.push({
          currency: "USD",
          rate: record.USD,
          timestamp: record.timestamp,
        });
      } else {
        candidates.push({ currency: "USD", ...asRecord(record.USD) });
      }
    }
  };

  if (root) {
    pushCandidate(root);
    pushCandidate(root.event);
    pushCandidate(root.data);
    pushCandidate(root.payload);
  }
  if (Array.isArray(body)) {
    for (const item of body) pushCandidate(item);
  }

  for (const candidate of candidates) {
    const record = asRecord(candidate);
    const nested = record ? asRecord(record.data) : null;
    const picked = pickRateFields(nested) ?? pickRateFields(record);
    if (picked?.currency === "USD") {
      return {
        currency: "USD",
        rate: picked.rate,
        timestamp: picked.timestamp,
        fetchedAt: nowIso,
        source: "webhook",
      };
    }
  }

  return null;
}

/** Persist a webhook (or manual) USD quote into the durable Fulus cache. */
export async function applyFulusWebhookRate(
  body: unknown,
  now = new Date(),
): Promise<FulusCache | null> {
  const parsed = parseFulusWebhookPayload(body);
  if (!parsed) return null;
  const entry: FulusCache = {
    ...parsed,
    fetchedAt: now.toISOString(),
    source: "webhook",
  };
  await writeFulusCache(entry);
  return entry;
}

/**
 * Fulus parallel-market USD→LYD.
 * Prefer webhook/disk/Redis cache; fall back to Bearer API when cache is stale.
 */
export async function fetchFulusUsdQuote(now = new Date()): Promise<UsdQuote> {
  const cached = await readFulusCache();
  if (cached && cacheFresh(cached.fetchedAt, now)) {
    return toQuote(cached, now);
  }

  const apiToken = token();
  if (!apiToken) {
    if (cached) return toQuote(cached, now);
    throw new SourceError("Set FULUS_API_TOKEN in .env to use Fulus.");
  }

  let response: Response;
  try {
    response = await fetch(FULUS_URL, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiToken}`,
      },
    });
  } catch {
    if (cached) return toQuote(cached, now);
    throw new SourceError("Could not reach Fulus.");
  }

  const raw = await response.text();
  let payload: FulusResponse;
  try {
    payload = JSON.parse(raw) as FulusResponse;
  } catch {
    if (cached) return toQuote(cached, now);
    throw new SourceError("Fulus returned an unreadable response.");
  }

  if (!response.ok) {
    if (cached) return toQuote(cached, now);
    throw new SourceError(
      payload.message || payload.error || `Fulus error (${response.status}).`,
    );
  }

  const rate = Number(payload.data?.rate);
  const timestamp = String(payload.data?.timestamp ?? "").trim();
  if (!Number.isFinite(rate) || rate <= 0 || !timestamp) {
    if (cached) return toQuote(cached, now);
    throw new SourceError("Fulus returned no USD rate.");
  }

  const entry: FulusCache = {
    currency: String(payload.data?.currency ?? "USD").toUpperCase(),
    rate,
    timestamp,
    fetchedAt: now.toISOString(),
    source: "api",
  };
  await writeFulusCache(entry);
  return toQuote(entry, now);
}

export function hasFulusToken(): boolean {
  return Boolean(token());
}
