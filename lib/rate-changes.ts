import { formatAmount, formatThousandSdg } from "@/lib/format";

export type RatePoint = {
  id: string;
  label: string;
  rate: number | null;
  /** Base notification title; rose/fell is appended when both values exist. */
  title: string;
  /** Unit shown after the numbers, such as LYD or SDG. */
  unit: string;
  /** Digits after the decimal used to format the numbers. Defaults to 2. */
  decimals?: number;
  /**
   * Only alert when |new − lastAlerted| is at least this much.
   * Small moves leave the baseline unchanged so a later move can still reach the threshold.
   */
  minDelta?: number;
};

export type RateSnapshot = Record<string, number | null>;

export type RateAlert = {
  title: string;
  body: string;
};

function formatRate(rate: number, decimals: number): string {
  return decimals >= 3 ? formatThousandSdg(rate) : formatAmount(rate);
}

export function rateSnapshot(points: RatePoint[]): RateSnapshot {
  return Object.fromEntries(points.map((point) => [point.id, point.rate]));
}

/**
 * Build alerts from the last alerted baseline.
 * Returns the next baseline to persist (only advances when a point is new or alerts).
 */
export function applyRateAlerts(
  previous: RateSnapshot | null,
  next: RatePoint[],
): { alerts: RateAlert[]; baseline: RateSnapshot } {
  const baseline: RateSnapshot = { ...(previous ?? {}) };
  const alerts: RateAlert[] = [];

  for (const point of next) {
    const decimals = point.decimals ?? 2;
    const after = point.rate;

    if (!(point.id in baseline)) {
      baseline[point.id] = after;
      continue;
    }

    const before = baseline[point.id] ?? null;
    const minDelta = point.minDelta;

    if (minDelta != null) {
      if (before == null || after == null) {
        if (before !== after) {
          baseline[point.id] = after;
        }
        continue;
      }
      if (Math.abs(after - before) + 1e-12 < minDelta) {
        continue;
      }
    } else if (before === after) {
      continue;
    } else if (
      before != null &&
      after != null &&
      Math.round(before * 10 ** decimals) === Math.round(after * 10 ** decimals)
    ) {
      continue;
    }

    const beforeText = before == null ? "unavailable" : formatRate(before, decimals);
    const afterText = after == null ? "unavailable" : formatRate(after, decimals);

    let title = `${point.title} updated`;
    if (before != null && after != null) {
      if (after > before) title = `${point.title} rose`;
      else if (after < before) title = `${point.title} fell`;
    }

    alerts.push({
      title,
      body: `${point.label} ${beforeText} → ${afterText} ${point.unit}`,
    });
    baseline[point.id] = after;
  }

  return { alerts, baseline };
}
