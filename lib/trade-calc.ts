export type TradeInputs = {
  /** LYD spent to buy. */
  lydAmount: number;
  /**
   * When set, USDT comes from this actual amount (LYD paid ÷ USDT received
   * becomes the effective rate). Otherwise USDT = LYD ÷ usdBasis.
   */
  usdtReceived?: number | null;
  /** LYD per 1 USD, before commission. Used only when usdtReceived is empty. */
  usdRate: number;
  /** Commission percent on the USD rate (0 = none, 2 = 2%, or any custom). */
  commissionPercent: number;
  /** SDG per 1 USDT when buying SDG (Binance sell-ad price). */
  sdgBuyRate: number;
  /** LYD received for each 1,000 SDG when selling. */
  sellRatePerThousandSdg: number;
};

export type TradeResult = {
  /** LYD per 1 USDT actually used (quoted basis, or LYD ÷ USDT received). */
  usdBasis: number;
  usdt: number;
  sdgTotal: number;
  sdgBuyRate: number;
  soldLyd: number;
  /** soldLyd − lydAmount. Positive means a gain. */
  profit: number;
  /** True when USDT came from the amount received, not from the rate quote. */
  fromActualUsdt: boolean;
  commissionPercent: number;
};

export function usdBasis(usdRate: number, commissionPercent: number): number {
  const percent = Number.isFinite(commissionPercent) ? commissionPercent : 0;
  if (!(percent > 0)) return usdRate;
  return usdRate * (1 + percent / 100);
}

/**
 * LYD → USDT (from rate or from actual USDT received), then USDT → SDG.
 * Selling SDG back uses LYD per 1,000 SDG.
 */
export function calculateTrade(input: TradeInputs): TradeResult | null {
  const {
    lydAmount,
    usdtReceived,
    usdRate,
    commissionPercent,
    sdgBuyRate,
    sellRatePerThousandSdg,
  } = input;

  if (!(lydAmount > 0) || !(sdgBuyRate > 0) || !(sellRatePerThousandSdg > 0)) {
    return null;
  }

  const fromActualUsdt = usdtReceived != null && usdtReceived > 0;
  let basis: number;
  let usdt: number;

  if (fromActualUsdt) {
    usdt = usdtReceived;
    basis = lydAmount / usdt;
  } else {
    if (!(usdRate > 0)) return null;
    basis = usdBasis(usdRate, commissionPercent);
    usdt = lydAmount / basis;
  }

  if (!(basis > 0) || !(usdt > 0)) return null;

  const sdgTotal = usdt * sdgBuyRate;
  const soldLyd = (sdgTotal / 1000) * sellRatePerThousandSdg;

  return {
    usdBasis: basis,
    usdt,
    sdgTotal,
    sdgBuyRate,
    soldLyd,
    profit: soldLyd - lydAmount,
    fromActualUsdt,
    commissionPercent: fromActualUsdt ? 0 : commissionPercent,
  };
}

/** Suggested LYD per 1,000 SDG from a LYD-per-USDT basis and Binance price. */
export function buyRatePerThousand(
  lydPerUsdt: number,
  sdgBuyRate: number,
): number | null {
  if (!(lydPerUsdt > 0) || !(sdgBuyRate > 0)) return null;
  return (lydPerUsdt / sdgBuyRate) * 1000;
}

/** Suggested LYD per 1,000 SDG from the quoted USD rate path. */
export function suggestedSellRate(
  usdRate: number,
  commissionPercent: number,
  sdgBuyRate: number,
): number | null {
  if (!(usdRate > 0) || !(sdgBuyRate > 0)) return null;
  return buyRatePerThousand(usdBasis(usdRate, commissionPercent), sdgBuyRate);
}
