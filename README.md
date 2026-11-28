# LYD ⇄ SDG Rates

Mobile-first report of the Libya parallel-market dollar rate, crossed with the Binance P2P USDT sell price in Sudanese pounds.

The browser only calls `/api/rates`. That route fetches both sources on the server, so the page never hits Telegram or Binance directly.

## What it shows

- **USD rate** — LYD per 1 USD, from the newest post containing `الدولار=` on the selected Telegram channel. The switcher lists [@lydollar](https://t.me/lydollar) and [@libya_dollar](https://t.me/libya_dollar), each with that channel’s own rate beside the name. The choice is remembered in the browser. The post time is shown in Africa/Tripoli (UTC+2). If that post is from an earlier Tripoli day, the card is marked “not updated today”.
- **USD rate with 2% commission** — that rate × 1.02.
- **Binance sell price** — the highest `adv.price` among USDT/SDG sell ads that accept **Bank of Khartoum** and are not marked Restricted (Binance privilege / BTC limits).
- **Four cross rates**, each with the SDG price used, `1 LYD = … SDG`, and `1,000 SDG = … LYD`:
  - Sell price, no commission
  - Sell price, 2% commission
  - Sell − 100, no commission
  - Sell − 100, 2% commission

Most figures are rounded to 2 decimals with thousands separators. The `1,000 SDG = … LYD` figure uses 3 decimals. If one source fails, the other still renders and the missing one is marked.

**Calculate** tab: enter an LYD amount and either estimate USDT from the USD rate (no commission, 2%, or a custom %), or enter the USDT you actually received. Edit the Binance SDG buy price. It shows total USDT, total SDG, buy rate per 1,000 SDG, and the SDG buy rate. Enter a sell rate as LYD per 1,000 SDG to get total LYD sold and profit (sold − buy).

**Copy report** puts the same figures on the clipboard as plain text for WhatsApp.

**Notifications** live on `/alerts`, opened from the upper-right ☰ menu. Alerts fire when a `1,000 SDG → LYD` rate moves by **0.01 or more** (for example 0.889 → 0.899 or 0.879).

- **Background push** (recommended on Vercel): Upstash Redis stores subscriptions + last rates; Vercel Cron calls `/api/cron/check-rates` and Web Push notifies even with the tab closed.
- **Tab alerts**: the open tab polls `/api/rates` about once a minute (fallback / no Redis).
- **Desktop toasts**: local `npm run dev` / `npm start` only.

## Run locally

Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

`npm run build` then `npm start` runs the production server. In development the 60-second cache is not applied the same way as on Vercel; production caches a successful response for 60 seconds.

## Desktop (Tauri) — `tauri` branch

This branch adds a Windows desktop shell. The Vercel web app is unchanged on `master` (`npm run build` / deploy still works the same).

Requires [Rust](https://rustup.rs/) and WebView2 (usually already on Windows 10/11).

```bash
npm install
npm run tauri:dev
```

That starts Next.js on port **1420** and opens a native window (so it won’t clash with a normal `npm run dev` on 3000). Rate checks run every minute in the Node process (no Vercel Cron). Desktop toasts work from ☰ → Notifications.

Packaged installer (needs Node on PATH for the bundled Next server):

```bash
npm run tauri:build
```

Installers land under `src-tauri/target/release/bundle/`.

## Deploy on Vercel

1. Push this folder to a Git host, or run `npx vercel` from the project root.
2. Import the repo in the Vercel dashboard. Framework preset: **Next.js**.
3. Create a free [Upstash Redis](https://upstash.com/) database and copy the REST URL + token into Vercel env:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
4. Generate VAPID keys (`npx web-push generate-vapid-keys`) and set:
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
5. Set a random `CRON_SECRET` (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`).
6. Deploy.

`vercel.json` pins **Frankfurt** (`fra1`) and a cron job on `/api/cron/check-rates` every minute. Binance blocks many US IPs, so `fra1` matters.

**Cron note:** Vercel Hobby may only allow daily crons. For every-minute checks on Hobby, point an external cron (for example cron-job.org) at:

`GET https://your-app.vercel.app/api/cron/check-rates`  
Header: `Authorization: Bearer <CRON_SECRET>`

On Pro, the built-in `* * * * *` schedule is enough.

After deploy, open ☰ → **Notifications** → **Turn on background push**.

`app/api/rates/route.ts` exports `revalidate = 60`, so a successful report is reused for 60 seconds. A failed source is not cached, and Refresh can try it again immediately.

See `.env.example` for the full variable list.

## Calculations

`usd` is LYD per 1 USD. `sell` is SDG per 1 USDT. `usdComm = usd × 1.02`.

For a sell price `p` (either `sell` or `sell − 100`) and a dollar basis `b` (either `usd` or `usdComm`):

- 1 LYD = `p / b` SDG
- 1,000 SDG = `b / p × 1000` LYD
