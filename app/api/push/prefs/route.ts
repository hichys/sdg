import { getAlertPrefsResponse, setAlertPrefs } from "@/lib/alert-prefs";
import { isServerlessHost } from "@/lib/runtime-env";
import { ensureRateWatcher } from "@/lib/rate-watcher";

export const runtime = "nodejs";

export async function GET() {
  return Response.json(await getAlertPrefsResponse());
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    desktop?: unknown;
    webPush?: unknown;
  } | null;
  const current = await getAlertPrefsResponse();
  const next = await setAlertPrefs({
    desktop: typeof body?.desktop === "boolean" ? body.desktop : current.desktop,
    webPush: typeof body?.webPush === "boolean" ? body.webPush : current.webPush,
  });

  if (!isServerlessHost() && (next.desktop || next.webPush)) {
    ensureRateWatcher();
  }

  return Response.json(next);
}
