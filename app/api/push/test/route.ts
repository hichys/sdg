import { hasDurableStore } from "@/lib/redis";
import { isServerlessHost } from "@/lib/runtime-env";
import { ensureRateWatcher, sendTestAlert } from "@/lib/rate-watcher";

export const runtime = "nodejs";

export async function POST() {
  if (isServerlessHost() && !hasDurableStore()) {
    return Response.json(
      {
        ok: false,
        desktop: false,
        webPush: 0,
        error:
          "Configure Upstash Redis and VAPID keys for server test alerts on Vercel, or use a browser test notification.",
      },
      { status: 503 },
    );
  }

  ensureRateWatcher();
  try {
    const result = await sendTestAlert();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Test alert failed.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
