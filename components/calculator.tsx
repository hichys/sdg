"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatAmount, formatThousandSdg } from "@/lib/format";
import {
  buyRatePerThousand,
  calculateTrade,
  suggestedSellRate,
  usdBasis,
} from "@/lib/trade-calc";
import type { RatesResponse } from "@/lib/types";

type BuyMode = "rate" | "actual";
type CommissionMode = "none" | "two" | "custom";

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function resolveCommissionPercent(
  mode: CommissionMode,
  customRaw: string,
): number | null {
  if (mode === "none") return 0;
  if (mode === "two") return 2;
  const custom = parseNumber(customRaw);
  if (custom == null || custom < 0) return null;
  return custom;
}

export function Calculator({ data }: { data: RatesResponse | null }) {
  const [buyMode, setBuyMode] = useState<BuyMode>("rate");
  const [lydAmount, setLydAmount] = useState("");
  const [usdtReceived, setUsdtReceived] = useState("");
  const [commissionMode, setCommissionMode] = useState<CommissionMode>("none");
  const [customCommission, setCustomCommission] = useState("1.5");
  const [usdRate, setUsdRate] = useState("");
  const [sdgBuyRate, setSdgBuyRate] = useState("");
  const [sellRate, setSellRate] = useState("");
  const seeded = useRef(false);

  useEffect(() => {
    if (seeded.current || !data?.usd || !data.sell) return;
    const usd = data.usd.rate;
    const sdg = data.sell.price;
    const timer = window.setTimeout(() => {
      if (seeded.current) return;
      seeded.current = true;
      setUsdRate(String(usd));
      setSdgBuyRate(String(sdg));
      const sell = suggestedSellRate(usd, 0, sdg);
      if (sell != null) setSellRate(sell.toFixed(3));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [data]);

  const commissionPercent = resolveCommissionPercent(
    commissionMode,
    customCommission,
  );

  function useLiveRates() {
    if (!data?.usd || !data.sell) return;
    const usd = data.usd.rate;
    const sdg = data.sell.price;
    setUsdRate(String(usd));
    setSdgBuyRate(String(sdg));
    const percent = commissionPercent ?? 0;
    const sell = suggestedSellRate(usd, percent, sdg);
    if (sell != null) setSellRate(sell.toFixed(3));
  }

  const usdValue = parseNumber(usdRate);
  const sdgBuyValue = parseNumber(sdgBuyRate);
  const sellValue = parseNumber(sellRate);
  const lydValue = parseNumber(lydAmount);
  const usdtValue = parseNumber(usdtReceived);

  const effectiveBasis = useMemo(() => {
    if (buyMode === "actual") {
      if (
        lydValue == null ||
        usdtValue == null ||
        !(lydValue > 0) ||
        !(usdtValue > 0)
      ) {
        return null;
      }
      return lydValue / usdtValue;
    }
    if (usdValue == null || !(usdValue > 0) || commissionPercent == null) {
      return null;
    }
    return usdBasis(usdValue, commissionPercent);
  }, [buyMode, lydValue, usdtValue, usdValue, commissionPercent]);

  const buyPerThousand = useMemo(() => {
    if (effectiveBasis == null || sdgBuyValue == null) return null;
    return buyRatePerThousand(effectiveBasis, sdgBuyValue);
  }, [effectiveBasis, sdgBuyValue]);

  const result =
    lydValue != null &&
    sdgBuyValue != null &&
    sellValue != null &&
    (buyMode === "actual"
      ? usdtValue != null && usdtValue > 0
      : usdValue != null && usdValue > 0 && commissionPercent != null)
      ? calculateTrade({
          lydAmount: lydValue,
          usdtReceived: buyMode === "actual" ? usdtValue : null,
          usdRate: usdValue ?? 0,
          commissionPercent: commissionPercent ?? 0,
          sdgBuyRate: sdgBuyValue,
          sellRatePerThousandSdg: sellValue,
        })
      : null;

  const commissionLabel =
    commissionPercent == null
      ? null
      : commissionPercent === 0
        ? null
        : ` (with ${formatAmount(commissionPercent).replace(/\.00$/, "")}%)`;

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
              Buy with LYD
            </h2>
            <p className="mt-1 text-sm text-muted">
              Estimate from the USD rate, or enter the USDT you actually received.
            </p>
          </div>
          <button
            type="button"
            onClick={useLiveRates}
            disabled={!data?.usd || !data.sell}
            className="shrink-0 text-xs font-semibold text-green underline decoration-line underline-offset-2 disabled:opacity-40"
          >
            Use live rates
          </button>
        </div>

        <div
          role="group"
          aria-label="Buy calculation mode"
          className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-sunken p-1"
        >
          <button
            type="button"
            aria-pressed={buyMode === "rate"}
            onClick={() => setBuyMode("rate")}
            className={`h-11 rounded-xl text-sm font-semibold ${
              buyMode === "rate" ? "bg-card text-ink" : "text-muted"
            }`}
          >
            From USD rate
          </button>
          <button
            type="button"
            aria-pressed={buyMode === "actual"}
            onClick={() => setBuyMode("actual")}
            className={`h-11 rounded-xl text-sm font-semibold ${
              buyMode === "actual" ? "bg-card text-ink" : "text-muted"
            }`}
          >
            From USDT received
          </button>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-muted">Amount in LYD</span>
            <input
              type="text"
              inputMode="decimal"
              value={lydAmount}
              onChange={(event) => setLydAmount(event.target.value)}
              placeholder="e.g. 1000"
              className="mt-1.5 h-12 w-full rounded-2xl border border-line bg-card px-4 text-base tabular-nums outline-none focus:border-green"
            />
          </label>
          {buyMode === "actual" ? (
            <label className="block">
              <span className="text-xs font-semibold text-muted">
                USDT received
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={usdtReceived}
                onChange={(event) => setUsdtReceived(event.target.value)}
                placeholder="e.g. 91.32"
                className="mt-1.5 h-12 w-full rounded-2xl border border-line bg-card px-4 text-base tabular-nums outline-none focus:border-green"
              />
            </label>
          ) : null}
        </div>

        {buyMode === "rate" ? (
          <div className="mt-3 space-y-3">
            <div
              role="group"
              aria-label="Commission"
              className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-sunken p-1"
            >
              <button
                type="button"
                aria-pressed={commissionMode === "none"}
                onClick={() => setCommissionMode("none")}
                className={`h-11 rounded-xl text-sm font-semibold ${
                  commissionMode === "none" ? "bg-card text-ink" : "text-muted"
                }`}
              >
                None
              </button>
              <button
                type="button"
                aria-pressed={commissionMode === "two"}
                onClick={() => setCommissionMode("two")}
                className={`h-11 rounded-xl text-sm font-semibold ${
                  commissionMode === "two" ? "bg-card text-ink" : "text-muted"
                }`}
              >
                2%
              </button>
              <button
                type="button"
                aria-pressed={commissionMode === "custom"}
                onClick={() => setCommissionMode("custom")}
                className={`h-11 rounded-xl text-sm font-semibold ${
                  commissionMode === "custom" ? "bg-card text-ink" : "text-muted"
                }`}
              >
                Custom
              </button>
            </div>
            {commissionMode === "custom" ? (
              <label className="block">
                <span className="text-xs font-semibold text-muted">
                  Custom commission (%)
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customCommission}
                  onChange={(event) => setCustomCommission(event.target.value)}
                  placeholder="e.g. 1.5"
                  className="mt-1.5 h-12 w-full rounded-2xl border border-line bg-card px-4 text-base tabular-nums outline-none focus:border-green"
                />
              </label>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-xs leading-5 text-muted">
            Effective USD rate is LYD paid ÷ USDT received. Commission is already
            in the amount you got.
          </p>
        )}

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {buyMode === "rate" ? (
            <label className="block">
              <span className="text-xs font-semibold text-muted">
                USD rate (LYD per 1 USD)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={usdRate}
                onChange={(event) => setUsdRate(event.target.value)}
                className="mt-1.5 h-12 w-full rounded-2xl border border-line bg-card px-4 text-base tabular-nums outline-none focus:border-green"
              />
            </label>
          ) : (
            <div className="rounded-2xl border border-line bg-sunken px-4 py-3">
              <p className="text-xs font-semibold text-muted">
                Effective USD rate
              </p>
              <p className="mt-2 font-serif text-2xl tabular-nums">
                {effectiveBasis != null ? formatAmount(effectiveBasis) : "–"}
              </p>
              <p className="mt-1 text-[11px] text-muted">LYD per 1 USDT</p>
            </div>
          )}
          <label className="block">
            <span className="text-xs font-semibold text-muted">
              SDG buy rate (SDG per 1 USDT)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={sdgBuyRate}
              onChange={(event) => setSdgBuyRate(event.target.value)}
              className="mt-1.5 h-12 w-full rounded-2xl border border-line bg-card px-4 text-base tabular-nums outline-none focus:border-green"
            />
            <span className="mt-1 block text-[11px] text-muted">
              Binance sell-ad price — editable
            </span>
          </label>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <Stat
          label="Total USDT"
          value={result ? formatAmount(result.usdt) : "–"}
          unit="USDT"
        />
        <Stat
          label="Total SDG"
          value={result ? formatAmount(result.sdgTotal) : "–"}
          unit="SDG"
        />
        <Stat
          label="SDG buy rate"
          value={
            sdgBuyValue != null && sdgBuyValue > 0
              ? formatAmount(sdgBuyValue)
              : "–"
          }
          unit="SDG per 1 USDT"
        />
        <Stat
          label="Buy rate per 1,000 SDG"
          value={
            buyPerThousand != null ? formatThousandSdg(buyPerThousand) : "–"
          }
          unit="LYD per 1,000 SDG"
        />
      </section>

      <section>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
          Sell SDG
        </h2>
        <p className="mt-1 text-sm text-muted">
          Enter how many LYD you get for 1,000 SDG. Editing this does not change
          the buy rates above.
        </p>
        <label className="mt-4 block">
          <span className="text-xs font-semibold text-muted">
            Sell rate (LYD per 1,000 SDG)
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={sellRate}
            onChange={(event) => setSellRate(event.target.value)}
            placeholder="e.g. 0.881"
            className="mt-1.5 h-12 w-full rounded-2xl border border-line bg-card px-4 text-base tabular-nums outline-none focus:border-green"
          />
        </label>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <Stat
          label="Bought with LYD"
          value={lydValue != null && lydValue > 0 ? formatAmount(lydValue) : "–"}
          unit="LYD"
        />
        <Stat
          label="Total sold"
          value={result ? formatAmount(result.soldLyd) : "–"}
          unit="LYD"
        />
        <Stat
          label="Profit (sold − buy)"
          value={result ? formatAmount(result.profit) : "–"}
          unit="LYD"
          tone={
            result == null
              ? "default"
              : result.profit > 0
                ? "good"
                : result.profit < 0
                  ? "bad"
                  : "default"
          }
        />
      </section>

      {result ? (
        <p className="text-xs leading-5 text-muted">
          {formatAmount(lydValue ?? 0)} LYD → {formatAmount(result.usdt)} USDT
          {result.fromActualUsdt
            ? ` at ${formatAmount(result.usdBasis)} LYD/USDT`
            : (commissionLabel ?? "")}{" "}
          → {formatAmount(result.sdgTotal)} SDG at{" "}
          {formatAmount(result.sdgBuyRate)}
          {buyPerThousand != null
            ? ` (${formatThousandSdg(buyPerThousand)} LYD / 1,000 SDG buy)`
            : ""}
          . Selling at {formatThousandSdg(sellValue ?? 0)} LYD / 1,000 SDG
          returns {formatAmount(result.soldLyd)} LYD.
        </p>
      ) : (
        <p className="text-xs leading-5 text-muted">
          {buyMode === "actual"
            ? "Enter LYD paid and USDT received, plus the SDG rates, to see the totals."
            : "Enter an LYD amount and keep the rates filled to see the totals."}
        </p>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  unit,
  tone = "default",
}: {
  label: string;
  value: string;
  unit: string;
  tone?: "default" | "good" | "bad";
}) {
  const valueClass =
    tone === "good"
      ? "text-green"
      : tone === "bad"
        ? "text-danger"
        : "text-ink";

  return (
    <article className="rounded-2xl border border-line bg-card px-4 py-4">
      <h3 className="text-[13px] font-semibold leading-5 tracking-tight">{label}</h3>
      <p
        className={`mt-3 font-serif text-3xl leading-none tracking-tight tabular-nums ${valueClass}`}
      >
        {value}
      </p>
      <p className="mt-2 text-xs text-muted">{unit}</p>
    </article>
  );
}
