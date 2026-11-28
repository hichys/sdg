export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  // Vercel functions sleep between requests — the file-based watcher cannot run there.
  if (process.env.VERCEL) return;

  const { ensureRateWatcher } = await import("./lib/rate-watcher");
  ensureRateWatcher();
}
