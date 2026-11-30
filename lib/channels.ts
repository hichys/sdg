export const CHANNELS = [
  {
    id: "lydollar",
    label: "@lydollar",
    handle: "lydollar",
    url: "https://t.me/lydollar",
  },
  {
    id: "libya_dollar",
    label: "@libya_dollar",
    handle: "libya_dollar",
    url: "https://t.me/libya_dollar",
  },
  {
    id: "fulus",
    label: "Fulus",
    handle: "fulus",
    url: "https://fulus.ly/",
  },
] as const;

export type Channel = (typeof CHANNELS)[number];
export type ChannelId = Channel["id"];

export const DEFAULT_CHANNEL: Channel = CHANNELS[0];

const CHANNEL_IDS = new Set<string>(CHANNELS.map((channel) => channel.id));

export function isChannelId(value: string | null | undefined): value is ChannelId {
  return typeof value === "string" && CHANNEL_IDS.has(value);
}

/** Unknown ids fall back to the default channel. Handles are never taken from the request. */
export function getChannel(id: string | null | undefined): Channel {
  return CHANNELS.find((channel) => channel.id === id) ?? DEFAULT_CHANNEL;
}

export function channelPreviewUrl(channel: Channel): string {
  return `https://t.me/s/${channel.handle}`;
}
