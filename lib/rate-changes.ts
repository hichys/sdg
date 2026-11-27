import { formatAmount } from "@/lib/format";

export type RatePoint = {
  id: string;
  label: string;
  rate: number | null;
};

export type RateSnapshot = Record<string, number | null>;

function key(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return "none";
  return String(Math.round(rate * 100));
}

export function rateSnapshot(channels: RatePoint[]): RateSnapshot {
  return Object.fromEntries(channels.map((channel) => [channel.id, channel.rate]));
}

/** Lines for channels whose USD rate changed. Empty when nothing changed. */
export function rateChangeLines(
  previous: RateSnapshot,
  next: RatePoint[],
): string[] {
  const lines: string[] = [];
  for (const channel of next) {
    if (!(channel.id in previous)) continue;
    const before = previous[channel.id] ?? null;
    if (key(before) === key(channel.rate)) continue;
    const beforeText = before == null ? "unavailable" : formatAmount(before);
    const afterText = channel.rate == null ? "unavailable" : formatAmount(channel.rate);
    lines.push(`${channel.label} ${beforeText} → ${afterText}`);
  }
  return lines;
}
