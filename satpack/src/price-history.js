import { liveMarket } from "./market.js";
import { pumpData } from "./pump-market.js";

export const intervals = { "1s": 1, "30s": 30, "1m": 60, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };
export const refreshMs = (interval) => interval === "1s" ? 2000 : interval === "30s" ? 6000 : 30000;
const history = new Map();

function closes(points, step) {
  const buckets = new Map();
  for (const [t, price] of [...points].sort((a, b) => a[0] - b[0]))
    if (Number.isFinite(t) && t > 0 && Number.isFinite(price) && price > 0)
      buckets.set(Math.floor(t / step) * step, price);
  const ordered = [...buckets];
  const start = (ordered.at(-1)?.[0] ?? 0) - 95 * step;
  return ordered.filter(([time]) => time >= start);
}

export function previewHistory(r, interval) {
  const step = intervals[interval], end = r.at + 86400 - 1;
  const seed = Array.from(r.slug).reduce((v, ch) => Math.imul(v, 31) + ch.charCodeAt(0) | 0, 7);
  const level = t => Math.sin(t / 6800 + seed) * .18 + Math.sin(t / 839 + seed) * .08 +
    Math.sin(t / 61 + seed) * .025 + Math.sin(t / 5 + seed) * .007 + Math.sin(t * 1.7 + seed) * .003;
  const points = [];
  const last = Math.floor(end / step) * step;
  for (let t = Math.max(Math.floor(r.at / step) * step, last - 95 * step); t <= last; t += step) {
    const closeTime = Math.min(end, t + step - 1);
    points.push([t, r.priceUsd * Math.exp(level(closeTime) - level(end))]);
  }
  return { points, unit: "USD", source: "Simulated prices" };
}

async function poolCandles(mint, pool, interval) {
  const units = {s:"second", m:"minute", h:"hour", d:"day"};
  const url = new URL("https://api.geckoterminal.com/api/v2/networks/solana/pools/" +
    encodeURIComponent(pool) + "/ohlcv/" + units[interval.at(-1)]);
  url.search = new URLSearchParams({ aggregate: parseInt(interval, 10), limit: 96, currency: "usd", token: mint });
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(3500) });
  if (!response.ok) return [];
  const data = await response.json();
  return (data.data?.attributes?.ohlcv_list || []).map(row => [row[0], row[4]]);
}

export function liveHistory(mint, interval) {
  const key = mint + "/" + interval, previous = history.get(key);
  if (previous && Date.now() < previous.until) return previous.promise;
  const entry = { until: Infinity };
  entry.promise = (async () => {
    const step = intervals[interval];
    const feed = await pumpData(mint, interval).catch(() => null);
    if (feed?.points?.length)
      return { points: closes(feed.points, step), unit: "USD", source: "pump.fun · trade closes" };
    const pair = await liveMarket(mint);
    if (pair?.pairAddress) {
      const points = closes(await poolCandles(mint, pair.pairAddress, interval).catch(() => []), step);
      if (points.length) return { points, unit: "USD", source: "GeckoTerminal · pool closes" };
    }
    const chain = await import("./chain-prices.js").then(api => api.chainPrices(mint)).catch(() => null);
    if (chain?.points.length)
      return { points: closes(chain.points, step), unit: chain.unit, source: "Solana · recent confirmed observations" };
    return previous?.series || { points: [], unit: "USD", source: "Awaiting price history" };
  })().then(series => {
    entry.series = series;
    return series;
  }).finally(() => { entry.until = Date.now() + refreshMs(interval) - 100; });
  history.set(key, entry);
  return entry.promise;
}
