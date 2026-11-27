import { getVapidKeys } from "@/lib/vapid";

export const runtime = "nodejs";

export async function GET() {
  const keys = await getVapidKeys();
  return Response.json({ publicKey: keys.publicKey });
}
