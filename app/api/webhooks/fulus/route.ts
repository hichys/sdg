import { createHmac, timingSafeEqual } from "node:crypto";
import {
  applyFulusWebhookRate,
  fetchFulusUsdQuote,
  fulusWebhookEventName,
  isFulusWebhookPing,
  parseFulusWebhookPayload,
  writeFulusCache,
} from "@/lib/fulus";

export const runtime = "nodejs";
export const maxDuration = 15;

function webhookSecret(): string | null {
  const value = process.env.FULUS_WEBHOOK_SECRET?.trim();
  return value || null;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  try {
    return timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

function header(request: Request, name: string): string | null {
  return request.headers.get(name);
}

/** Collect every plausible signature header value Fulus might send. */
function collectSignatureValues(request: Request): string[] {
  const names = [
    "signature",
    "x-signature",
    "x-fulus-signature",
    "x-webhook-signature",
    "x-hub-signature-256",
    "x-hub-signature",
    "webhook-signature",
    "x-svix-signature",
  ];
  const out = new Set<string>();
  for (const name of names) {
    const value = header(request, name);
    if (!value) continue;
    const trimmed = value.trim();
    out.add(trimmed);
    out.add(trimmed.replace(/^(sha256|sha1)=/i, ""));
    for (const part of trimmed.split(/[,\s]+/)) {
      const piece = part.trim().replace(/^(sha256|sha1|v1|v0)=/i, "");
      if (piece) out.add(piece);
    }
  }
  return [...out];
}

function presentAuthHeaderNames(request: Request): string[] {
  const names = [
    "authorization",
    "signature",
    "x-signature",
    "x-fulus-signature",
    "x-webhook-signature",
    "x-hub-signature-256",
    "x-hub-signature",
    "webhook-signature",
    "x-svix-signature",
    "x-fulus-secret",
    "x-webhook-secret",
    "x-timestamp",
    "x-fulus-timestamp",
    "webhook-timestamp",
  ];
  return names.filter((name) => Boolean(header(request, name)));
}

function hmacHex(secret: string, payload: string, algo: "sha256" | "sha1"): string {
  return createHmac(algo, secret).update(payload, "utf8").digest("hex");
}

function hmacBase64(
  secret: string,
  payload: string,
  algo: "sha256" | "sha1",
): string {
  return createHmac(algo, secret).update(payload, "utf8").digest("base64");
}

function candidatePayloads(request: Request, rawBody: string): string[] {
  const payloads = new Set<string>([rawBody]);
  const timestamps = [
    header(request, "x-timestamp"),
    header(request, "x-fulus-timestamp"),
    header(request, "webhook-timestamp"),
    header(request, "x-svix-timestamp"),
  ].filter(Boolean) as string[];

  for (const ts of timestamps) {
    payloads.add(`${ts}.${rawBody}`);
    payloads.add(`${ts}:${rawBody}`);
  }

  const stripeLike =
    header(request, "x-signature") ||
    header(request, "signature") ||
    header(request, "webhook-signature");
  if (stripeLike) {
    const match = stripeLike.match(/(?:^|,)\s*t=(\d+)/);
    if (match?.[1]) {
      payloads.add(`${match[1]}.${rawBody}`);
    }
  }

  return [...payloads];
}

function verifySigningSecret(request: Request, rawBody: string): boolean {
  const secret = webhookSecret();
  if (!secret) return false;

  const auth = header(request, "authorization");
  if (auth === `Bearer ${secret}`) return true;
  if (auth === secret) return true;

  const custom =
    header(request, "x-fulus-secret") || header(request, "x-webhook-secret");
  if (custom && safeEqual(custom, secret)) return true;

  const provided = collectSignatureValues(request);
  if (provided.length === 0) return false;

  const expected = new Set<string>();
  for (const payload of candidatePayloads(request, rawBody)) {
    expected.add(hmacHex(secret, payload, "sha256"));
    expected.add(hmacBase64(secret, payload, "sha256"));
    expected.add(hmacHex(secret, payload, "sha1"));
    expected.add(hmacBase64(secret, payload, "sha1"));
    expected.add(`sha256=${hmacHex(secret, payload, "sha256")}`);
  }

  return provided.some((got) =>
    [...expected].some((want) => safeEqual(got, want)),
  );
}

function payloadPreview(body: unknown): unknown {
  try {
    const text = JSON.stringify(body);
    if (text.length <= 800) return body;
    return { truncated: true, preview: `${text.slice(0, 800)}…` };
  } catch {
    return null;
  }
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
 * Docs only say “rates updated”; Test often sends `{ event: "ping"|… }` with no rate.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const secretConfigured = Boolean(webhookSecret());
  const headersSeen = presentAuthHeaderNames(request);

  if (!verifySigningSecret(request, rawBody)) {
    return Response.json(
      {
        error: "Unauthorized.",
        configured: secretConfigured,
        headersSeen,
        hint: secretConfigured
          ? "Signature did not match FULUS_WEBHOOK_SECRET. Re-copy the Signing Secret from Fulus into Vercel (no quotes) and redeploy."
          : "FULUS_WEBHOOK_SECRET is missing on Vercel.",
      },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return Response.json({ error: "Expected JSON body." }, { status: 400 });
  }

  const event = fulusWebhookEventName(body);

  // Dashboard Test button — acknowledge without requiring a USD quote.
  if (isFulusWebhookPing(body) && !parseFulusWebhookPayload(body)) {
    return Response.json({
      ok: true,
      received: "ping",
      event: event || "ping",
    });
  }

  let entry = await applyFulusWebhookRate(body);

  // Notification-style event: "rate updated" but no quote embedded → pull via API.
  if (!entry && process.env.FULUS_API_TOKEN?.trim()) {
    try {
      const quote = await fetchFulusUsdQuote(new Date());
      entry = {
        currency: "USD",
        rate: quote.rate,
        timestamp: quote.postedAt,
        fetchedAt: new Date().toISOString(),
        source: "api",
      };
      await writeFulusCache(entry);
    } catch {
      // fall through to 422 with payload preview
    }
  }

  if (!entry) {
    return Response.json(
      {
        ok: false,
        error:
          "No USD rate in payload. Real updates should include currency/rate/timestamp (or data: { … }).",
        event: event || null,
        receivedKeys:
          body && typeof body === "object" && !Array.isArray(body)
            ? Object.keys(body as object)
            : typeof body,
        payload: payloadPreview(body),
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
    event: event || null,
  });
}
