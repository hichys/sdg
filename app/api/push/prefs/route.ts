import { getAlertPrefs, setAlertPrefs } from "@/lib/alert-prefs";
import { ensureRateWatcher } from "@/lib/rate-watcher";

export const runtime = "nodejs";

export async function GET() {
  return Response.json(await getAlertPrefs());
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    desktop?: unknown;
    webPush?: unknown;
  } | null;
  const current = await getAlertPrefs();
  const next = await setAlertPrefs({
    desktop: typeof body?.desktop === "boolean" ? body.desktop : current.desktop,
    webPush: typeof body?.webPush === "boolean" ? body.webPush : current.webPush,
  });
  if (next.desktop || next.webPush) ensureRateWatcher();
  return Response.json(next);
}
