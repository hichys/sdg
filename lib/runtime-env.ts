/** True on Vercel (and similar) where the filesystem is not durable. */
export function isServerlessHost(): boolean {
  return Boolean(process.env.VERCEL) || process.env.NEXT_RUNTIME === "edge";
}
