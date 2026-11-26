const amount = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 1117.1608 → "1,117.16" */
export function formatAmount(value: number): string {
  return amount.format(value);
}
