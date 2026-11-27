import { formatAmount } from "@/lib/format";

export type RatePoint = {
  id: string;
  label: string;
  rate: number | null;
  /** Notification title when this price changes. */
  title: string;
  /** Unit shown after the numbers, such as LYD or SDG. */
  unit: string;
};

export type RateSnapshot = Record<string, number | null>;

export type RateAlert = {
  title: string;
  body: string;
};

function key(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return "none";
  return String(Math.round(rate * 100));
}

export function rateSnapshot(points: RatePoint[]): RateSnapshot {
  return Object.fromEntries(points.map((point) => [point.id, point.rate]));
}

/** One alert per price that changed. A new id is a baseline, not an alert. */
export function rateAlerts(previous: RateSnapshot, next: RatePoint[]): RateAlert[] {
  const alerts: RateAlert[] = [];
  for (const point of next) {
    if (!(point.id in previous)) continue;
    const before = previous[point.id] ?? null;
    if (key(before) === key(point.rate)) continue;
    const beforeText = before == null ? "unavailable" : formatAmount(before);
    const afterText = point.rate == null ? "unavailable" : formatAmount(point.rate);
    alerts.push({
      title: point.title,
      body: `${point.label} ${beforeText} → ${afterText} ${point.unit}`,
    });
  }
  return alerts;
}
