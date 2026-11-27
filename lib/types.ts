export type ChannelInfo = {
  id: string;
  label: string;
  url: string;
  /** LYD per 1 USD. Null when that channel could not be read. */
  rate: number | null;
};

export type UsdQuote = {
  /** LYD per 1 USD, from the latest matching post on the selected channel. */
  rate: number;
  /** rate × 1.02. Full precision; round only when displaying. */
  withCommission: number;
  /** ISO timestamp from the Telegram post (UTC). */
  postedAt: string;
  /** Post time in Africa/Tripoli, without the timezone suffix. */
  postedAtLabel: string;
  /** False when the post's Tripoli calendar day is before today. */
  updatedToday: boolean;
};

export type SellQuote = {
  /** Highest tradeable Bank of Khartoum Binance P2P USDT sell price, SDG per 1 USDT. Restricted ads are skipped. */
  price: number;
};

export type Scenario = {
  id: "sell-plain" | "sell-fee" | "minus-plain" | "minus-fee";
  title: string;
  /** SDG price used in this row (sell, or sell − 100). */
  priceUsed: number;
  /** 1 LYD = this many SDG. Null when the price cannot be used. */
  lydToSdg: number | null;
  /** LYD received for 1,000 SDG. Null when the price cannot be used. */
  thousandSdgToLyd: number | null;
  error: string | null;
};

export type RatesResponse = {
  fetchedAt: string;
  fetchedAtLabel: string;
  channel: ChannelInfo;
  /** Every channel, with its own USD rate, for the switcher. */
  channels: ChannelInfo[];
  usd: UsdQuote | null;
  usdError: string | null;
  sell: SellQuote | null;
  sellError: string | null;
  scenarios: Scenario[] | null;
};
