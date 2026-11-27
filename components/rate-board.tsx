"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppMenu } from "@/components/app-menu";
import { Calculator } from "@/components/calculator";
import { CHANNELS, getChannel, type ChannelId } from "@/lib/channels";
import { formatAmount, formatThousandSdg } from "@/lib/format";
import { buildReport } from "@/lib/report";
import type { RatesResponse, Scenario } from "@/lib/types";

const CHANNEL_STORAGE_KEY = "lyd-sdg-channel";
const TAB_STORAGE_KEY = "lyd-sdg-tab";

type Phase = "loading" | "ready" | "refreshing" | "failed";
type Tab = "rates" | "calculate";

function isRatesResponse(value: unknown): value is RatesResponse {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<RatesResponse>;
  return (
    typeof record.fetchedAtLabel === "string" &&
    typeof record.channel?.id === "string" &&
    Array.isArray(record.channels) &&
    (record.scenarios === null || Array.isArray(record.scenarios))
  );
}

export function RateBoard() {
  const [data, setData] = useState<RatesResponse | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [banner, setBanner] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [channel, setChannel] = useState<ChannelId>(CHANNELS[0].id);
  const [tab, setTab] = useState<Tab>("rates");
  const hasData = useRef(false);
  const requestId = useRef(0);

  const load = useCallback(async (manual: boolean, channelId: ChannelId) => {
    const id = ++requestId.current;
    setPhase(manual && hasData.current ? "refreshing" : "loading");
    setBanner(null);
    try {
      const response = await fetch(
        `/api/rates?channel=${encodeURIComponent(channelId)}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("status");
      const body: unknown = await response.json();
      if (!isRatesResponse(body)) throw new Error("shape");
      if (id !== requestId.current) return;
      hasData.current = true;
      setData(body);
      setPhase("ready");
    } catch {
      if (id !== requestId.current) return;
      if (hasData.current) {
        setBanner("Couldn't refresh. Showing the last report.");
        setPhase("ready");
      } else {
        setBanner("Couldn't load rates. Check your connection and try again.");
        setPhase("failed");
      }
    }
  }, []);

  useEffect(() => {
    const initial = getChannel(localStorage.getItem(CHANNEL_STORAGE_KEY)).id;
    const savedTab = localStorage.getItem(TAB_STORAGE_KEY);
    const timer = window.setTimeout(() => {
      setChannel(initial);
      if (savedTab === "rates" || savedTab === "calculate") setTab(savedTab);
      void load(false, initial);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function selectTab(next: Tab) {
    setTab(next);
    localStorage.setItem(TAB_STORAGE_KEY, next);
  }

  function selectChannel(next: ChannelId) {
    if (next === channel) return;
    setChannel(next);
    localStorage.setItem(CHANNEL_STORAGE_KEY, next);
    void load(true, next);
  }

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyReport() {
    if (!data) return;
    const text = buildReport(data);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
  }

  const busy = phase === "loading" || phase === "refreshing";
  const showSkeleton = phase === "loading" && !data;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-6 md:max-w-3xl md:pt-10">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-green">
              Parallel market
            </p>
            <h1 className="mt-2 font-serif text-[2.05rem] leading-none tracking-tight md:text-5xl">
              LYD ⇄ SDG Rates
            </h1>
          </div>
          <AppMenu />
        </div>
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {data
            ? `Last updated ${data.fetchedAtLabel} · Tripoli`
            : phase === "failed"
              ? "No report yet"
              : "Fetching live rates…"}
        </p>
        <div
          role="radiogroup"
          aria-label="Telegram channel"
          className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-sunken p-1"
        >
          {CHANNELS.map((item) => {
            const selected = item.id === channel;
            const rate = data?.channels.find((entry) => entry.id === item.id)?.rate;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={
                  rate == null ? item.label : `${item.label}, ${formatAmount(rate)} LYD`
                }
                onClick={() => selectChannel(item.id)}
                className={`flex h-12 items-center justify-between gap-1 rounded-xl px-2.5 text-sm font-semibold ${
                  selected ? "bg-card text-ink" : "text-muted"
                }`}
              >
                <span className="truncate">{item.label}</span>
                <span className="shrink-0 tabular-nums text-green">
                  {rate == null ? "–" : formatAmount(rate)}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void load(true, channel)}
          disabled={busy}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl bg-action text-base font-semibold text-on-action transition-colors hover:bg-action-hover disabled:cursor-wait disabled:opacity-60"
        >
          {phase === "refreshing"
            ? "Refreshing…"
            : phase === "loading" && !data
              ? "Loading…"
              : "Refresh"}
          </button>
        <div
          role="tablist"
          aria-label="App sections"
          className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-sunken p-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-rates"
            aria-selected={tab === "rates"}
            aria-controls="panel-rates"
            onClick={() => selectTab("rates")}
            className={`h-11 rounded-xl text-sm font-semibold ${
              tab === "rates" ? "bg-card text-ink" : "text-muted"
            }`}
          >
            Rates
          </button>
          <button
            type="button"
            role="tab"
            id="tab-calculate"
            aria-selected={tab === "calculate"}
            aria-controls="panel-calculate"
            onClick={() => selectTab("calculate")}
            className={`h-11 rounded-xl text-sm font-semibold ${
              tab === "calculate" ? "bg-card text-ink" : "text-muted"
            }`}
          >
            Calculate
          </button>
        </div>
      </header>

      {banner ? (
        <p
          role="status"
          className="mt-4 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {banner}
        </p>
      ) : null}

      <main
        className={`mt-6 flex-1 ${tab === "rates" ? "pb-32" : "pb-10"}`}
        aria-busy={busy}
      >
        {tab === "rates" ? (
          <div
            role="tabpanel"
            id="panel-rates"
            aria-labelledby="tab-rates"
          >
            {showSkeleton ? (
              <SkeletonGrid />
            ) : data ? (
              <div className={phase === "refreshing" ? "opacity-70" : undefined}>
                <section className="grid gap-3 md:grid-cols-3">
                  <h2 className="sr-only">Source rates</h2>
                  {data.usd ? (
                    <SourceCard
                      label="USD rate"
                      value={formatAmount(data.usd.rate)}
                      unit="LYD per 1 USD"
                      detail={`${data.channel.label} · ${data.usd.postedAtLabel} · Tripoli`}
                      badge={data.usd.updatedToday ? null : "not updated today"}
                    />
                  ) : (
                    <MissingCard
                      label="USD rate"
                      message={data.usdError ?? "Missing"}
                    />
                  )}
                  {data.usd ? (
                    <SourceCard
                      label="USD rate with 2% commission"
                      value={formatAmount(data.usd.withCommission)}
                      unit="LYD per 1 USD"
                      detail="2% added on the LYD to USD step"
                    />
                  ) : (
                    <MissingCard
                      label="USD rate with 2% commission"
                      message="Needs the USD rate"
                    />
                  )}
                  {data.sell ? (
                    <SourceCard
                      label="Binance sell price"
                      value={formatAmount(data.sell.price)}
                      unit="SDG per 1 USDT"
                      detail="Highest Bank of Khartoum sell ad (Restricted skipped)"
                    />
                  ) : (
                    <MissingCard
                      label="Binance sell price"
                      message={data.sellError ?? "Missing"}
                    />
                  )}
                </section>

                <section className="mt-8">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                    Cross rates
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    SDG to LYD is always per 1,000 SDG.
                  </p>
                  {data.scenarios ? (
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      {data.scenarios.map((scenario) => (
                        <ResultCard key={scenario.id} scenario={scenario} />
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 rounded-2xl border border-dashed border-line bg-card px-4 py-5 text-sm text-muted">
                      Cross rates need both the USD rate and the Binance sell price.
                    </p>
                  )}
                </section>

                <p className="mt-8 text-xs leading-5 text-muted">
                  From the{" "}
                  <a
                    className="underline decoration-line underline-offset-2"
                    href={data.channel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {data.channel.label}
                  </a>{" "}
                  channel and Binance P2P. Parallel-market figures, not a bank quote.
                </p>
              </div>
            ) : null}
          </div>
        ) : (
          <div
            role="tabpanel"
            id="panel-calculate"
            aria-labelledby="tab-calculate"
          >
            <Calculator data={data} />
          </div>
        )}
      </main>

      {tab === "rates" ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-bg/90 backdrop-blur-md">
          <div className="mx-auto w-full max-w-lg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:max-w-3xl">
            <button
              type="button"
              onClick={() => void copyReport()}
              disabled={!data}
              className="flex h-12 w-full items-center justify-center rounded-2xl border border-ink bg-ink text-base font-semibold text-bg disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? "Copied" : "Copy report"}
            </button>
            <p className="sr-only" aria-live="polite">
              {copied ? "Report copied" : ""}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SourceCard({
  label,
  value,
  unit,
  detail,
  badge,
}: {
  label: string;
  value: string;
  unit: string;
  detail: string;
  badge?: string | null;
}) {
  return (
    <article className="rounded-2xl border border-line bg-card px-4 py-4">
      <h3 className="text-[13px] font-semibold leading-5 tracking-tight">{label}</h3>
      <p className="mt-3 font-serif text-4xl leading-none tracking-tight text-green tabular-nums">
        {value}
      </p>
      <p className="mt-2 text-xs text-muted">{unit}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted">{detail}</p>
        {badge ? (
          <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber">
            {badge}
          </span>
        ) : null}
      </div>
    </article>
  );
}

function MissingCard({ label, message }: { label: string; message: string }) {
  return (
    <article className="rounded-2xl border border-dashed border-danger/40 bg-danger-soft px-4 py-4">
      <h3 className="text-[13px] font-semibold leading-5 tracking-tight">{label}</h3>
      <p className="mt-3 text-sm font-medium text-danger">Unavailable</p>
      <p className="mt-1 text-xs leading-5 text-danger">{message}</p>
    </article>
  );
}

function ResultCard({ scenario }: { scenario: Scenario }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className="px-4 pt-4">
        <h3 className="text-[13px] font-semibold leading-5 tracking-tight">
          {scenario.title}
        </h3>
        <p className="mt-1 text-xs text-muted tabular-nums">
          SDG price used: {formatAmount(scenario.priceUsed)}
        </p>
      </div>
      {scenario.lydToSdg != null && scenario.thousandSdgToLyd != null ? (
        <>
          <div className="px-4 pt-4 pb-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              1 LYD
            </p>
            <p className="mt-1 font-serif text-[2.6rem] leading-none tracking-tight text-ink tabular-nums">
              {formatAmount(scenario.lydToSdg)}
              <span className="ml-2 align-middle font-sans text-sm font-medium text-muted">
                SDG
              </span>
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-3 border-t border-line bg-sunken px-4 py-3">
            <span className="text-xs text-muted">1,000 SDG</span>
            <span className="font-serif text-2xl leading-none tabular-nums">
              {formatThousandSdg(scenario.thousandSdgToLyd)}
              <span className="ml-1.5 font-sans text-sm font-medium text-muted">LYD</span>
            </span>
          </div>
        </>
      ) : (
        <p className="px-4 pt-4 pb-4 text-sm text-danger">
          {scenario.error ?? "Unavailable"}
        </p>
      )}
    </article>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid gap-3" aria-hidden="true">
      <div className="grid gap-3 md:grid-cols-3">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
      <Skeleton className="mt-5 h-56" />
      <Skeleton className="h-56" />
    </div>
  );
}

function Skeleton({ className }: { className: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-line bg-card ${className} motion-reduce:animate-none`}
    />
  );
}
