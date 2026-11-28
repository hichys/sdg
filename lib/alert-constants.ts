/** Alert only when 1,000 SDG → LYD moves by at least this much. */
export const THOUSAND_SDG_MIN_DELTA = 0.01;

/** How often the browser poller refreshes rates while alerts are on. */
export const ALERT_POLL_MS = 60_000;

export const CLIENT_ALERT_PREFS_KEY = "lyd-sdg-client-alerts";
export const CLIENT_ALERT_BASELINE_KEY = "lyd-sdg-alert-baseline";
