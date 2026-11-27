import { formatAmount, formatThousandSdg } from "@/lib/format";

export type RatePoint = {
  id: string;
  label: string;
  rate: number | null;
  /** Base notification title; rose/fell is appended when both values exist. */
  title: string;
  /** Unit shown after the numbers, such as LYD or SDG. */
  unit: string;
  /** Digits after the decimal used to detect a change. Defaults to 2. */
  decimals?: number;
};

export type RateSnapshot = Record<string, number | null>;

export type RateAlert = {
  title: string;
  body: string;
};

function key(rate: number | null | undefined, decimals: number): string {
  if (rate == null || !Number.isFinite(rate)) return "none";
  const scale = 10 ** decimals;
  return String(Math.round(rate * scale));
}

function formatRate(rate: number, decimals: number): string {
  return decimals >= 3 ? formatThousandSdg(rate) : formatAmount(rate);
}

export function rateSnapshot(points: RatePoint[]): RateSnapshot {
  return Object.fromEntries(points.map((point) => [point.id, point.rate]));
}

/** One alert per price that changed. A new id is a baseline, not an alert. */
export function rateAlerts(previous: RateSnapshot, next: RatePoint[]): RateAlert[] {
  const alerts: RateAlert[] = [];
  for (const point of next) {
    if (!(point.id in previous)) continue;
    const decimals = point.decimals ?? 2;
    const before = previous[point.id] ?? null;
    if (key(before, decimals) === key(point.rate, decimals)) continue;

    const beforeText = before == null ? "unavailable" : formatRate(before, decimals);
    const afterText = point.rate == null ? "unavailable" : formatRate(point.rate, decimals);

    let title = `${point.title} updated`;
    if (before != null && point.rate != null) {
      if (point.rate > before) title = `${point.title} rose`;
      else if (point.rate < before) title = `${point.title} fell`;
    }

    alerts.push({
      title,
      body: `${point.label} ${beforeText} → ${afterText} ${point.unit}`,
    });
  }
  return alerts;
}
