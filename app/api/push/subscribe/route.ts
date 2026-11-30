import {
  PushStoreError,
  removeSubscription,
  saveSubscription,
  type PushSubscriptionRecord,
} from "@/lib/push-store";
import { hasDurableStore } from "@/lib/redis";
import { ensureRateWatcher } from "@/lib/rate-watcher";

export const runtime = "nodejs";

function parseSubscription(value: unknown): PushSubscriptionRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  if (
    typeof record.endpoint !== "string" ||
    !record.endpoint.startsWith("https://") ||
    typeof record.keys?.p256dh !== "string" ||
    typeof record.keys.auth !== "string"
  ) {
    return null;
  }
  return {
    endpoint: record.endpoint,
    keys: { p256dh: record.keys.p256dh, auth: record.keys.auth },
  };
}

export async function POST(request: Request) {
  if (!hasDurableStore()) {
    return Response.json(
      {
        ok: false,
        error:
          "Push storage is not configured. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN on Vercel.",
      },
      { status: 503 },
    );
  }

  const subscription = parseSubscription(await request.json().catch(() => null));
  if (!subscription) {
    return Response.json({ error: "Invalid subscription." }, { status: 400 });
  }

  try {
    await saveSubscription(subscription);
    ensureRateWatcher();
    return Response.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof PushStoreError
        ? error.message
        : "Could not save this push subscription.";
    return Response.json({ ok: false, error: message }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint === "string") {
    try {
      await removeSubscription(body.endpoint);
    } catch {
      // Local unsubscribe is enough if storage is unavailable.
    }
  }
  return Response.json({ ok: true });
}
