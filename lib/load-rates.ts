import { unstable_cache } from "next/cache";
import { buildScenarios, COMMISSION_FACTOR } from "@/lib/calc";
import { CHANNELS, getChannel, type ChannelId } from "@/lib/channels";
import { fetchSellQuote, fetchUsdQuote, SourceError } from "@/lib/sources";
import { tripoliDateKey, tripoliLabel } from "@/lib/time";
import type { RatesResponse, SellQuote, UsdQuote } from "@/lib/types";

const cachedUsd = unstable_cache(
  async (channelId: ChannelId) => {
    const quote = await fetchUsdQuote(channelId);
    return { quote, asOf: new Date().toISOString() };
  },
  ["lyd-usd-quote"],
  { revalidate: 60 },
);

const cachedSell = unstable_cache(
  async () => {
    const quote = await fetchSellQuote();
    return { quote, asOf: new Date().toISOString() };
  },
  ["sdg-sell-quote"],
  { revalidate: 60 },
);

function errorMessage(reason: unknown, fallback: string): string {
  if (reason instanceof SourceError && reason.message) return reason.message;
  if (reason instanceof Error && reason.name === "SourceError" && reason.message) {
    return reason.message;
  }
  return fallback;
}

export async function loadRates(
  channelId: ChannelId,
  now = new Date(),
): Promise<RatesResponse> {
  const channel = getChannel(channelId);
  const [sellResult, ...usdResults] = await Promise.allSettled([
    cachedSell(),
    ...CHANNELS.map((item) => cachedUsd(item.id)),
  ]);

  const channels = CHANNELS.map((item, index) => {
    const result = usdResults[index];
    return {
      id: item.id,
      label: item.label,
      url: item.url,
      rate: result?.status === "fulfilled" ? result.value.quote.rate : null,
    };
  });

  const selected = usdResults[CHANNELS.findIndex((item) => item.id === channel.id)];
  let usd: UsdQuote | null = null;
  if (selected?.status === "fulfilled") {
    const posted = new Date(selected.value.quote.postedAt);
    usd = {
      rate: selected.value.quote.rate,
      withCommission: selected.value.quote.rate * COMMISSION_FACTOR,
      postedAt: selected.value.quote.postedAt,
      postedAtLabel: tripoliLabel(posted),
      updatedToday: tripoliDateKey(posted) === tripoliDateKey(now),
    };
  }

  const sell: SellQuote | null =
    sellResult.status === "fulfilled" ? sellResult.value.quote : null;

  const sampledAt = [selected, sellResult].flatMap((result) =>
    result?.status === "fulfilled" ? [new Date(result.value.asOf)] : [],
  );
  const fetchedAtDate =
    sampledAt.length > 0
      ? new Date(Math.max(...sampledAt.map((date) => date.getTime())))
      : now;

  return {
    fetchedAt: fetchedAtDate.toISOString(),
    fetchedAtLabel: tripoliLabel(fetchedAtDate),
    channel: channels.find((item) => item.id === channel.id) ?? {
      id: channel.id,
      label: channel.label,
      url: channel.url,
      rate: usd?.rate ?? null,
    },
    channels,
    usd,
    usdError:
      selected?.status === "rejected"
        ? errorMessage(selected.reason, `Could not read ${channel.label}.`)
        : null,
    sell,
    sellError:
      sellResult.status === "rejected"
        ? errorMessage(sellResult.reason, "Could not reach Binance P2P.")
        : null,
    scenarios:
      usd && sell ? buildScenarios(usd.rate, usd.withCommission, sell.price) : null,
  };
}
