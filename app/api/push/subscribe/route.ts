import { removeSubscription, saveSubscription, type PushSubscriptionRecord } from "@/lib/push-store";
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
  const subscription = parseSubscription(await request.json().catch(() => null));
  if (!subscription) {
    return Response.json({ error: "Invalid subscription." }, { status: 400 });
  }
  await saveSubscription(subscription);
  ensureRateWatcher();
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint === "string") {
    await removeSubscription(body.endpoint);
  }
  return Response.json({ ok: true });
}
