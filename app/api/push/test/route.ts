import { ensureRateWatcher, sendTestAlert } from "@/lib/rate-watcher";

export const runtime = "nodejs";

export async function POST() {
  ensureRateWatcher();
  try {
    const result = await sendTestAlert();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Test alert failed.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
