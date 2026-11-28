import { isServerlessHost } from "@/lib/runtime-env";
import { getVapidKeys } from "@/lib/vapid";

export const runtime = "nodejs";

export async function GET() {
  try {
    const keys = await getVapidKeys();
    return Response.json({ publicKey: keys.publicKey });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "VAPID keys are unavailable on this host.";
    return Response.json(
      {
        error: message,
        serverless: isServerlessHost(),
      },
      { status: 503 },
    );
  }
}
