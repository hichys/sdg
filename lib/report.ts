import { formatAmount, formatThousandSdg } from "@/lib/format";
import type { RatesResponse } from "@/lib/types";

/** Plain text for WhatsApp. Matches the figures shown on screen. */
export function buildReport(data: RatesResponse): string {
  const lines: string[] = [
    "LYD ⇄ SDG Rates",
    `Last updated: ${data.fetchedAtLabel} (Tripoli)`,
    `Channel: ${data.channel.label}`,
    "",
  ];

  if (data.usd) {
    const stale = data.usd.updatedToday ? "" : " — not updated today";
    lines.push(`USD rate: ${formatAmount(data.usd.rate)} LYD`);
    lines.push(`Post: ${data.usd.postedAtLabel} (Tripoli)${stale}`);
    lines.push(
      `USD rate with 2% commission: ${formatAmount(data.usd.withCommission)} LYD`,
    );
  } else {
    lines.push(`USD rate: unavailable (${data.usdError ?? "missing"})`);
  }

  lines.push("");

  if (data.sell) {
    lines.push(`Binance sell price: ${formatAmount(data.sell.price)} SDG`);
  } else {
    lines.push(
      `Binance sell price: unavailable (${data.sellError ?? "missing"})`,
    );
  }

  lines.push("");

  if (!data.scenarios) {
    lines.push("Cross rates: unavailable until both sources load.");
    return `${lines.join("\n")}\n`;
  }

  for (const scenario of data.scenarios) {
    lines.push(scenario.title);
    lines.push(`SDG price used: ${formatAmount(scenario.priceUsed)}`);
    if (scenario.lydToSdg == null || scenario.thousandSdgToLyd == null) {
      lines.push(scenario.error ?? "Unavailable");
    } else {
      lines.push(`1 LYD = ${formatAmount(scenario.lydToSdg)} SDG`);
      lines.push(`1,000 SDG = ${formatThousandSdg(scenario.thousandSdgToLyd)} LYD`);
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
