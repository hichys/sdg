import { checkRatesAndNotify } from "@/lib/rate-watcher";
import { hasDurableStore } from "@/lib/redis";

export const runtime = "nodejs";
export const maxDuration = 30;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!hasDurableStore()) {
    return Response.json(
      {
        ok: false,
        error: "Configure Upstash Redis before enabling cron alerts.",
      },
      { status: 503 },
    );
  }

  try {
    const result = await checkRatesAndNotify();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Cron check failed.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
