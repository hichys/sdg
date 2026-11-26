import type { Scenario } from "@/lib/types";

export const COMMISSION_FACTOR = 1.02;

const ROWS: Array<{
  id: Scenario["id"];
  title: string;
  basis: "plain" | "fee";
  price: "sell" | "minus";
}> = [
  {
    id: "sell-plain",
    title: "Sell price – no commission",
    basis: "plain",
    price: "sell",
  },
  {
    id: "sell-fee",
    title: "Sell price – 2% commission",
    basis: "fee",
    price: "sell",
  },
  {
    id: "minus-plain",
    title: "Sell −100 – no commission",
    basis: "plain",
    price: "minus",
  },
  {
    id: "minus-fee",
    title: "Sell −100 – 2% commission",
    basis: "fee",
    price: "minus",
  },
];

/**
 * usd is LYD per 1 USD. sell is SDG per 1 USDT.
 * usdWithCommission must already be usd × 1.02.
 *
 * No commission:  1 LYD = sell / usd SDG;  1,000 SDG = usd / sell × 1000 LYD
 * With commission: same formulas, using usd × 1.02 in place of usd.
 */
export function buildScenarios(
  usd: number,
  usdWithCommission: number,
  sell: number,
): Scenario[] {
  return ROWS.map((row) => {
    const priceUsed = row.price === "sell" ? sell : sell - 100;
    const basis = row.basis === "plain" ? usd : usdWithCommission;

    if (!(priceUsed > 0) || !(basis > 0)) {
      return {
        id: row.id,
        title: row.title,
        priceUsed,
        lydToSdg: null,
        thousandSdgToLyd: null,
        error: "This sell price cannot be used.",
      };
    }

    return {
      id: row.id,
      title: row.title,
      priceUsed,
      lydToSdg: priceUsed / basis,
      thousandSdgToLyd: (basis / priceUsed) * 1000,
      error: null,
    };
  });
}
