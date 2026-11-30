import { createHmac, timingSafeEqual } from "node:crypto";
import { applyFulusWebhookRate } from "@/lib/fulus";

export const runtime = "nodejs";
export const maxDuration = 15;

function webhookSecret(): string | null {
  return process.env.FULUS_WEBHOOK_SECRET?.trim() || null;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Normalize signature headers: raw hex/base64 or `sha256=…` / `v1,…`. */
function normalizeSignature(value: string): string[] {
  const trimmed = value.trim();
  const out = new Set<string>([trimmed]);
  const withoutAlgo = trimmed.replace(/^(sha256|sha1)=/i, "");
  out.add(withoutAlgo);
  for (const part of trimmed.split(",")) {
    const piece = part.trim().replace(/^(sha256|sha1|v1)=/i, "");
    if (piece) out.add(piece);
  }
  return [...out];
}

function signatureHeaders(request: Request): string[] {
  const names = [
    "x-fulus-signature",
    "x-webhook-signature",
    "x-signature",
    "x-hub-signature-256",
    "x-hub-signature",
    "webhook-signature",
  ];
  const values: string[] = [];
  for (const name of names) {
    const value = request.headers.get(name);
    if (value) values.push(...normalizeSignature(value));
  }
  return values;
}

function hmacHex(secret: string, rawBody: string, algo: "sha256" | "sha1"): string {
  return createHmac(algo, secret).update(rawBody, "utf8").digest("hex");
}

function hmacBase64(
  secret: string,
  rawBody: string,
  algo: "sha256" | "sha1",
): string {
  return createHmac(algo, secret).update(rawBody, "utf8").digest("base64");
}

function verifySigningSecret(request: Request, rawBody: string): boolean {
  const secret = webhookSecret();
  if (!secret) return false;

  // Shared-secret style (manual tests / some dashboards)
  const auth = request.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  const custom =
    request.headers.get("x-fulus-secret") ||
    request.headers.get("x-webhook-secret");
  if (custom && safeEqual(custom, secret)) return true;

  // HMAC signing secret (Fulus dashboard label)
  const provided = signatureHeaders(request);
  if (provided.length === 0) return false;

  const candidates = [
    hmacHex(secret, rawBody, "sha256"),
    hmacBase64(secret, rawBody, "sha256"),
    hmacHex(secret, rawBody, "sha1"),
    hmacBase64(secret, rawBody, "sha1"),
  ];

  return provided.some((got) =>
    candidates.some((expected) => safeEqual(got, expected)),
  );
}

/** Health / dashboard check — does not expose the secret. */
export async function GET() {
  return Response.json({
    ok: true,
    endpoint: "/api/webhooks/fulus",
    method: "POST",
    auth: "HMAC signing secret via FULUS_WEBHOOK_SECRET",
    configured: Boolean(webhookSecret()),
  });
}

/**
 * Fulus webhook receiver.
 * Dashboard URL: https://sdg-psi-lac.vercel.app/api/webhooks/fulus
 */
export async function POST(request: Request) {
  const rawBody = await request.text();

  if (!verifySigningSecret(request, rawBody)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return Response.json({ error: "Expected JSON body." }, { status: 400 });
  }

  const entry = await applyFulusWebhookRate(body);
  if (!entry) {
    return Response.json(
      {
        ok: false,
        error:
          "No USD rate in payload. Send currency/rate/timestamp (or data: { … }).",
      },
      { status: 422 },
    );
  }

  return Response.json({
    ok: true,
    currency: entry.currency,
    rate: entry.rate,
    timestamp: entry.timestamp,
    source: entry.source,
  });
}
