import { isServerlessHost } from "@/lib/runtime-env";
import { ensureRateWatcher, sendTestAlert } from "@/lib/rate-watcher";

export const runtime = "nodejs";

export async function POST() {
  if (isServerlessHost()) {
    return Response.json(
      {
        ok: false,
        desktop: false,
        webPush: 0,
        error:
          "Desktop test alerts need the local Node server. Use Send test alert in the browser on this page.",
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
