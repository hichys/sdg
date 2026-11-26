import { connection } from "next/server";
import { loadRates } from "@/lib/load-rates";

export const revalidate = 60;

// Binance blocks US IPs. Next.js forwards this to the host. On current
// Vercel, region codes here are deprecated, so vercel.json also sets
// "regions": ["fra1"] — that is what places this function in Frankfurt.
export const preferredRegion = "fra1";

export const maxDuration = 10;

export async function GET() {
  // Skip build-time prerender. The build container is often in the US,
  // where Binance refuses the call. The deployed function runs in fra1.
  await connection();

  const body = await loadRates();
  const complete = body.usd !== null && body.sell !== null;

  return Response.json(body, {
    headers: {
      "Cache-Control": complete
        ? "public, s-maxage=60, stale-while-revalidate=30"
        : "no-store",
    },
  });
}
