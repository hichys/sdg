import { COMMISSION_FACTOR } from "@/lib/calc";
import {
  channelPreviewUrl,
  getChannel,
  type ChannelId,
} from "@/lib/channels";
import { parseLydollarHtml } from "@/lib/lydollar";
import type { SellQuote, UsdQuote } from "@/lib/types";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const BINANCE_URL =
  "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search";

export class SourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceError";
  }
}

async function readBody(
  response: Response,
  errorMessage: string,
  blockedMessage = errorMessage,
): Promise<string> {
  if (!response.ok) {
    throw new SourceError(
      response.status === 403 || response.status === 451
        ? blockedMessage
        : errorMessage,
    );
  }
  return response.text();
}

export async function fetchUsdQuote(
  channelId: ChannelId,
  now = new Date(),
): Promise<UsdQuote> {
  const channel = getChannel(channelId);
  if (channel.id === "fulus") {
    const { fetchFulusUsdQuote } = await import("@/lib/fulus");
    return fetchFulusUsdQuote(now);
  }

  let response: Response;
  try {
    response = await fetch(channelPreviewUrl(channel), {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en,ar;q=0.8",
      },
    });
  } catch {
    throw new SourceError(`Could not reach ${channel.label}.`);
  }

  const html = await readBody(response, `Could not read ${channel.label}.`);
  const parsed = parseLydollarHtml(html, now);
  if (!parsed) {
    throw new SourceError("No dollar rate in the latest posts.");
  }

  return {
    ...parsed,
    withCommission: parsed.rate * COMMISSION_FACTOR,
  };
}

type BinanceAdRow = {
  privilegeType?: number | string | null;
  adv?: {
    price?: string;
    privilegeType?: number | string | null;
  };
};

type BinancePayload = {
  code?: string;
  data?: BinanceAdRow[];
};

/** Ads Binance marks Restricted (privilege / BTC limits) — not usable for trading. */
function isRestrictedAd(row: BinanceAdRow): boolean {
  const privilege = row.privilegeType ?? row.adv?.privilegeType;
  if (privilege == null || privilege === "") return false;
  const value = Number(privilege);
  return Number.isFinite(value) ? value !== 0 : true;
}

export async function fetchSellQuote(): Promise<SellQuote> {
  let response: Response;
  try {
    response = await fetch(BINANCE_URL, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        "User-Agent": BROWSER_UA,
        Accept: "application/json",
      },
      body: JSON.stringify({
        asset: "USDT",
        fiat: "SDG",
        tradeType: "SELL",
        page: 1,
        rows: 10,
        payTypes: ["BankofKhartoum"],
        publisherType: null,
      }),
    });
  } catch {
    throw new SourceError("Could not reach Binance P2P.");
  }

  const raw = await readBody(
    response,
    "Binance returned an error.",
    "Binance blocked this server. The function must run in Frankfurt (fra1), not a US region.",
  );
  let payload: BinancePayload;
  try {
    payload = JSON.parse(raw) as BinancePayload;
  } catch {
    throw new SourceError("Binance returned an unreadable response.");
  }

  if (payload.code !== "000000" || !Array.isArray(payload.data)) {
    throw new SourceError("Binance returned no SDG sell prices.");
  }

  const prices = payload.data
    .filter((row) => !isRestrictedAd(row))
    .map((row) => Number(row.adv?.price))
    .filter((price) => Number.isFinite(price) && price > 0);

  if (prices.length === 0) {
    throw new SourceError("Binance returned no tradeable SDG sell prices.");
  }

  return { price: Math.max(...prices) };
}
