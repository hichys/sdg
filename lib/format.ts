const amount = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const thousandSdg = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

/** 1117.1608 → "1,117.16" */
export function formatAmount(value: number): string {
  return amount.format(value);
}

/** 1,000 SDG → LYD, three decimals. 0.87916 → "0.879" */
export function formatThousandSdg(value: number): string {
  return thousandSdg.format(value);
}
